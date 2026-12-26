import { trace } from "@nopeer";
import { NINE_TABLE } from "@/core/constants.js";

export class ngRow {
	#parent;
	#newrow = -1;

	constructor(parent) {
		this.#parent = parent;
	}

	get at() {
		return this.#newrow;
	}
	set at(v) {
		this.#newrow = parseInt(v, 10);
	}

	count = () => this.#parent.rawRecords.length;
}

export class ngData {
	#host;
	#parent;
	#nextId = 0;
	#defaultHeight = [];
	#cacheCount = 0;

	static META_INDEX = {
		FILTER: 0,
		// GROUP: 1,
		// SELECT: 2,
		// EXPAND: 3
	};

	static ROW_STATE = {
		EMPTY: 'EMPTY',
		NORMAL: 'NORMAL',
		INSERT: 'INSERT',
		UPDATE: 'UPDATE',
		DELETE: 'DELETE'
	};

	constructor(host, parent) {
		this.#host = host;
		this.#parent = parent;
		this.#initialize();
	}


	#getValidRecords = () => {
		const rawRecords = this.#parent.rawRecords || [];
		return rawRecords.filter(item => item.m._[NINE_TABLE.META.INDEX.ROW_STATE] !== NINE_TABLE.ROW_STATE.DELETE);
	};

	getRawRecords = () => {
		return this.#parent.rawRecords || [];
	};


	#resetCount = () => {
		this.#cacheCount = this.#getValidRecords().length;
	};

	get length() {
		return this.#cacheCount;
	}

	get count() {
		return this.length;
	}

	count = () => {
		return this.length;
	};

	enhanceArray = (arr) => {
		if (!Array.isArray(arr)) arr = [arr];

		const host = this.#host;


		arr.extract = (colnm) => {
			const fields = host.fields.get();
			const idx = fields.indexOf(colnm);
			if (idx === -1) return [];

			return arr
				.filter(r => r && (r.v || r.record?.v))
				.map(r => {
					const rowValues = r.v || r.record?.v;
					return rowValues ? rowValues[idx] : undefined;
				});
		};


		/**
		const originalFilter = arr.filter.bind(arr);
		arr.filter = (predicate) => {
			if (typeof predicate !== 'function') {
				return this.enhanceArray(originalFilter(predicate));
			}

			const fields = host.fields.get();
			const fnStr = predicate.toString();

			let rewrittenStr = fnStr;
			fields.forEach((fieldName, idx) => {
				// 💡 r.DEPART를 만나면 일반 행(r.v)과 그루핑 행(r.record.v)을 모두 안전하게 탐색하도록 변환
				const regex = new RegExp(`\\b([a-zA-Z_$][\\w$]*)\\.${fieldName}\\b`, 'g');
				rewrittenStr = rewrittenStr.replace(regex, (match, paramName) => {
					return `(${paramName}?.v ? ${paramName}.v[${idx}] : (${paramName}?.record?.v ? ${paramName}.record.v[${idx}] : undefined))`;
				});
			});

			let compiledPredicate;
			try {
				compiledPredicate = (0, eval)(`(${rewrittenStr})`);
			} catch (e) {
				compiledPredicate = predicate;
			}

			const filteredArr = originalFilter(compiledPredicate);
			return this.enhanceArray(filteredArr);
		};
		*/

		return arr;
	};

	getColumnType = (colnm) => {

		const rawRecords = this.#parent.rawRecords || [];
		const colIdx = this.#host.fields.get().indexOf(colnm);
		if (colIdx === -1 || !Array.isArray(rawRecords)) return 'unknown';

		for (const record of rawRecords) {
			if (!record || !record.v) continue;
			const val = record.v[colIdx];

			if (val !== null && val !== undefined && val !== "") {
				if (typeof val === 'number') return 'number';
				if (typeof val === 'string') {
					return 'string';
				}
				if (typeof val === 'boolean') return 'boolean';
				return typeof val;
			}
		}

		return 'string';
	};

	getArray = (at, colnm) => {
		const validRecords = this.#getValidRecords();

		if (at === undefined || at === null) {
			return this.enhanceArray(validRecords);
			//return validRecords; // 변환 없이 배열 그대로 반환 (렌더링 최적화)
		}

		if (at < 0 || at >= validRecords.length) return null;

		const targetRecord = validRecords[at];

		if (colnm != null) {
			const fields = this.#host.fields.get();
			const idx = fields.indexOf(colnm);
			return (idx >= 0) ? targetRecord.v[idx] : null;
		}

		return targetRecord;
	};

	setArray = (rowIndex, colIndex, value) => {
		const validRecords = this.#getValidRecords();
		const rowData = validRecords[rowIndex];

		const oldValue = rowData.v[colIndex];
		if (oldValue !== value && rowData.__ng.rowState !== ngData.ROW_STATE.INSERT) {
			rowData.__ng.rowState = ngData.ROW_STATE.UPDATE;
		}

		rowData.v[colIndex] = value;
	};


	get = (at, colnm) => {
		const validRecords = this.#getValidRecords();

		if (at === undefined || at === null) {
			return this.#conv(validRecords);
		}

		if (at < 0 || at >= validRecords.length) return null;

		const targetRecord = validRecords[at];
		const fields = this.#host.fields.get();

		if (colnm != null) {
			const idx = fields.indexOf(colnm);
			return (idx >= 0) ? targetRecord.v[idx] : null;
		}

		return this.#conv(targetRecord);
	};

	getAll = () => {
		return this.#parent.rawRecords || [];
	};

	#initialize = () => {
		this.#defaultHeight = [];
		const templateElements = this.#host.template || [];
		Array.from(templateElements).forEach(el => {
			this.#defaultHeight.push(el.getBoundingClientRect?.().height || 24);
		});

		(this.#parent.rawRecords || []).forEach(v => {
			//if (!v.__ng) v.__ng = this.#getDefaultMeta();
			//v.__ng.height = this.#defaultHeight.slice();
		});
	};

	get source() {
		return this.#conv(this.#parent.rawRecords);
	}
	set source(v) {
		this.set(v);
	}

	#invalidatePending = null;

	#invalidate1 = () => {
		if (this.#invalidatePending) {
			return this.#invalidatePending;
		}

		this.#invalidatePending = new Promise((resolve, reject) => {
			requestAnimationFrame(() => {
				try {
					const start = performance.now();

					this.#host.shadowRoot
						.querySelectorAll("nine-table-sheet")
						.forEach(sheet => sheet.invalidate());

					this.#host.shadowRoot
						.querySelector("nine-table-sheets-footer")
						?.refresh();

					this.#host.layoutManager?.applyAutoHeight?.();

					const elapsed = performance.now() - start;

					resolve(elapsed);

				} catch (error) {
					reject(error);

				} finally {
					this.#invalidatePending = null;
				}
			});
		});

		return this.#invalidatePending;
	};

	#invalidate = () => {
		//setTimeout(() => {
			this.#host.shadowRoot
				.querySelectorAll("nine-table-sheet")
				.forEach(sheet => sheet.invalidate());

			requestAnimationFrame(() => {
				this.#host.shadowRoot
					.querySelector("nine-table-sheets-footer")
					?.refresh();
			});
			//this.#host.layoutManager?.applyAutoHeight?.();
		//});

	};

	set = (dataSource) => {

		return new Promise((resolve, reject) => {

			const loadData = () => {
				const start = performance.now();

				this.#host.loading = true;

				const scheduled = performance.now();

				const callbackStart = performance.now();

				const result = {
					rows: Array.isArray(dataSource)
						? dataSource.length
						: 1,

					timerDelay: callbackStart - scheduled,

					clear: 0,
					add: 0,
					invalidate: 0,
					processing: 0,
					total: 0
				};

				try {
					let t = performance.now();

					this.clear(false);

					result.clear = performance.now() - t;

					t = performance.now();

					this.add(dataSource, false, false);

					result.add = performance.now() - t;

					t = performance.now();

					this.#invalidate();

					result.invalidate = performance.now() - t;

					result.processing =
						performance.now() - callbackStart;

					// 기존 loading 해제 흐름 유지
					//setTimeout(() => {
						this.#host.loading = false;


						result.total =
							performance.now() - start;
						/**
						console.group(
							`[NineTable] ${result.rows.toLocaleString()} rows`
						);

						console.table({
							"Timer Delay": { ms: result.timerDelay.toFixed(3) },
							"Clear": { ms: result.clear.toFixed(3) },
							"Add": { ms: result.add.toFixed(3) },
							"Invalidate": { ms: result.invalidate.toFixed(3) },
							"Processing": { ms: result.processing.toFixed(3) },
							"Total": { ms: result.total.toFixed(3) }
						});

						console.groupEnd();
						*/
						resolve(result);

					//}, 0);

				} catch (error) {
					this.#host.loading = false;
					reject(error);
				}
			};

			if (this.#host.loaded) {
				loadData();
			} else {
				this.#host.addEventListener(
					NINE_TABLE.EVENT.LOAD,
					loadData,
					{ once: true }
				);
			}
		});
	};


	get nextId() {
		return this.#nextId++;
	}




	#getDefaultMeta = (rowid = 0) => {

		return {
			rowState: ngData.ROW_STATE.EMPTY,
			//deleted: false,
			//filtered: false,
			//height: this.#defaultHeight.slice(),
			//o: {},
			//c: {},
			//__: [0, 0, 0, 0, ngData.ROW_STATE.EMPTY, false, false, true, false, true, true, false, this.#defaultHeight.slice(), -1, {}, {}],
			_: [rowid, NINE_TABLE.ROW_STATE.EMPTY, [], []],
		};
	};

	reset = () => {
		this.#parent.rawRecords = [];
		this.#cacheCount = 0;
		this.#invalidate();
	};

	clear = (invalidate = true) => {
		this.#parent.rawRecords = [];

		if (this.#parent.viewRecords?.reset) {
			this.#parent.viewRecords.reset();
		}

		this.#nextId = 0;
		this.#cacheCount = 0;

		if (invalidate) {
			this.#invalidate();
		}
	};

	/**
	 * 내부 레코드({ v: [...] }) 또는 레코드 배열을 JSON 객체로 변환
	 * @param {object|Array} arr - 단일 레코드 또는 레코드 배열
	 * @param {boolean} includeMeta - __ng 메타 포함 여부 (기본: false, 순수 JSON)
	 */
	toJson = (arr, includeMeta = false) => {
		if (!arr) return arr;

		const isSingle = !Array.isArray(arr);
		const targetArr = isSingle ? [arr] : arr;
		const fields = this.#host.fields.get();

		const result = targetArr
			.filter(o => o && !o.__ng?.deleted)
			.map(o => {
				const obj = {};
				for (let i = 0; i < fields.length; i++) {
					const colnm = fields[i];
					obj[colnm] = o.v ? o.v[i] : o[colnm];
				}
				if (includeMeta && o.__ng) {
					obj.__ng = o.__ng;
				}
				return obj;
			});

		return isSingle ? result[0] : result;
	};

	#json2Array = (jsonArray) => {
		if (!Array.isArray(jsonArray)) {
			jsonArray = [jsonArray];
		}

		const configuredFields = this.#host.fields.get();

		const fields = configuredFields.length > 0
			? configuredFields
			: Object.keys(jsonArray[0] || {});

		const rowCount = jsonArray.length;
		const colCount = fields.length;

		const arr = new Array(rowCount);

		// 필드별 접근 코드를 한 번만 생성
		const body = fields
			.map(field => `row[${JSON.stringify(field)}] ?? ""`)
			.join(",");

		const convert = new Function(
			"row",
			`return [${body}];`
		);

		for (let i = 0; i < rowCount; i++) {
			arr[i] = {
				v: convert(jsonArray[i])
			};

			//jsonArray[i] = null;
		}

		return arr;
	};

	#defaultInsert = (arr) => {
		if (!Array.isArray(arr)) arr = [arr];
		arr.forEach(o => {
			const rowid = this.nextId;

			o.m = this.#getDefaultMeta(rowid);
			//o.__ng = o.m;
			//o.__ng.rowid = rowid;
			//o.__ng.rowState = ngData.ROW_STATE.INSERT;

			o.m._[NINE_TABLE.META.INDEX.ROWID] = rowid;
			o.m._[NINE_TABLE.META.INDEX.ROW_STATE] = NINE_TABLE.ROW_STATE.EMPTY;
		});
		return arr;
	};

	#getIndexFromRow = (rowid) => {
		const index = this.#parent.rawRecords.findIndex(record => {
			if (!record || !record.m || !record.m._) return false;
			return record.m._[NINE_TABLE.META.INDEX.ROWID] === rowid;
		});

		return index;
	}


	add = (dataSource, updateState = true, invalidate = true) => {

		/**
		const totalStart = performance.now();

		const result = {
			rows: 0,
			json2Array: 0,
			defaultInsert: 0,
			concat: 0,
			count: 0,
			updateState: 0,
			invalidate: 0,
			dispatchEvent: 0,
			total: 0
		};
		*/
		//let t;

		// 1. 데이터 기본값 처리
		if (dataSource === undefined) {
			dataSource = {};
		}

		// 2. JSON -> 내부 배열 변환
		//t = performance.now();

		const arr = this.#json2Array(dataSource);

		//result.json2Array = performance.now() - t;
		//result.rows = arr.length;


		// 3. 메타데이터 생성
		//t = performance.now();

		const processedArr = this.#defaultInsert(arr);

		//result.defaultInsert = performance.now() - t;


		// 4. rawRecords에 데이터 추가
		//t = performance.now();

		/**
		this.#parent.rawRecords =
			this.#parent.rawRecords.concat(processedArr);
		*/

		// 4. rawRecords에 데이터 추가
		const current = this.#parent.rawRecords;

		if (!current || current.length === 0) {
			// set()의 clear() 직후 등 빈 상태면 복사 없이 바로 대입 (O(1))
			this.#parent.rawRecords = processedArr;
		} else {
			// 기존 데이터가 있으면 배열 전체를 복제하지 않고 끝에 이어 붙임
			const baseLen = current.length;
			const addLen = processedArr.length;
			current.length = baseLen + addLen;
			for (let i = 0; i < addLen; i++) {
				current[baseLen + i] = processedArr[i];
			}
		}

		//result.concat = performance.now() - t;


		// 5. 유효 레코드 수 계산
		//t = performance.now();

		this.#cacheCount += processedArr.length;

		const row = this.count() - 1;

		//result.count = performance.now() - t;


		// 6. INSERT 상태 변경
		//t = performance.now();

		if (updateState) {
			processedArr.forEach(record => {
				record.m._[
					NINE_TABLE.META.INDEX.ROW_STATE
				] = NINE_TABLE.ROW_STATE.INSERT;
			});
		}

		//result.updateState = performance.now() - t;


		// 7. 화면 갱신 요청
		//t = performance.now();

		if (invalidate) {
			this.#invalidate();
		}


		//result.invalidate = performance.now() - t;


		// 8. ROW_ADDED 이벤트 발생
		//t = performance.now();

		this.#host.dispatchEvent(
			new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
				bubbles: true,
				detail: {
					target: this.#host,
					rowid: processedArr.length > 0
						? processedArr[0].m._[
							NINE_TABLE.META.INDEX.ROWID
						]
						: null
				}
			})
		);

		//result.dispatchEvent = performance.now() - t;


		// 9. 전체 실행 시간
		//result.total = performance.now() - totalStart;

		/**
		// 10. 측정 결과 출력
		console.group(
			`[NineTable ADD] ${result.rows.toLocaleString()} rows`
		);

		console.table({
			"JSON → Array": {
				ms: result.json2Array.toFixed(3)
			},
			"Default Insert": {
				ms: result.defaultInsert.toFixed(3)
			},
			"Array Concat": {
				ms: result.concat.toFixed(3)
			},
			"Count": {
				ms: result.count.toFixed(3)
			},
			"Update State": {
				ms: result.updateState.toFixed(3)
			},
			"Invalidate": {
				ms: result.invalidate.toFixed(3)
			},
			"Dispatch Event": {
				ms: result.dispatchEvent.toFixed(3)
			},
			"TOTAL": {
				ms: result.total.toFixed(3)
			}
		});

		console.groupEnd();
		*/
		return row;
	};


	insert = (rowid, dataSource, updateState = true) => {
		//trace.log("찾을 rowid:", rowid);

		if (dataSource === undefined) dataSource = {};
		const arr = this.#json2Array(dataSource);
		if (arr.length === 0) return -1;

		let targetIndex = this.#getIndexFromRow(rowid);
		if (targetIndex === -1) {
			targetIndex = this.#parent.rawRecords.length;
		}
		/**
		if (rowid !== undefined && rowid !== null) {
			targetIndex = this.#parent.rawRecords.findIndex(record => {
				if (!record || !record.m || !record.m._) return false;
				return record.m._[NINE_TABLE.META.INDEX.ROWID] === rowid;
			});
		} */

		const processedArr = this.#defaultInsert(arr);

		//if (targetIndex === -1) {
		//	targetIndex = this.#parent.rawRecords.length;
		//}

		this.#parent.rawRecords.splice(targetIndex, 0, ...processedArr);

		this.#cacheCount += processedArr.length;

		if (updateState) {
			processedArr.forEach((_, idx) => {
				const target = this.#parent.rawRecords[targetIndex + idx];

				if (target && target.m && target.m._) {
					target.m._[NINE_TABLE.META.INDEX.ROW_STATE] = NINE_TABLE.ROW_STATE.INSERT;
				}
			});
		}

		this.#invalidate();

		this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
			bubbles: true,
			detail: { target: this.#host, rowid: processedArr.length > 0 ? processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID] : null }
		}));

		return processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID]; // 삽입된 실제 배열 인덱스 반환
	};

	remove = (v) => {
		const rawList = Array.isArray(v) ? v : [parseInt(v, 10)];
		if (rawList.length === 0) return 0;

		const ROWID_IDX = NINE_TABLE.META.INDEX.ROWID;
		const STATE_IDX = NINE_TABLE.META.INDEX.ROW_STATE;
		const INSERT_STATE = NINE_TABLE.ROW_STATE.INSERT;
		const DELETE_STATE = NINE_TABLE.ROW_STATE.DELETE;

		// 1. 삭제 대상 rowid Set (O(U))
		const targetIds = new Set();
		for (let i = 0; i < rawList.length; i++) {
			const id = parseInt(rawList[i], 10);
			if (!Number.isNaN(id)) targetIds.add(id);
		}
		if (targetIds.size === 0) return 0;

		const records = this.#parent.rawRecords;
		const nextRecords = [];
		let removedCount = 0;
		let needsCompact = false;

		// 2. rawRecords 전체를 딱 1번만 순회 (O(N))
		for (let i = 0; i < records.length; i++) {
			const record = records[i];
			const meta = record?.m?._;
			if (!meta) {
				nextRecords.push(record);
				continue;
			}

			const rowid = meta[ROWID_IDX];
			if (!targetIds.has(rowid)) {
				nextRecords.push(record);
				continue;
			}

			const state = meta[STATE_IDX];
			if (state === INSERT_STATE) {
				// INSERT 상태는 배열에서 물리 제거
				needsCompact = true;
				removedCount++;
			} else {
				if (state !== DELETE_STATE) {
					meta[STATE_IDX] = DELETE_STATE;
					removedCount++;
				}
				nextRecords.push(record);
			}
		}

		if (needsCompact) {
			this.#parent.rawRecords = nextRecords;
		}

		this.#rowIndexDirty = true; // update()용 인덱스 맵을 쓰고 있다면 같이 무효화
		this.#resetCount();
		this.#invalidate();

		this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_REMOVED, {
			bubbles: true,
			detail: { target: this.#host, rowid: rawList[0] ?? null }
		}));

		return removedCount;
	};

	#rowIndexById = new Map();
	#rowIndexDirty = true;

	#rebuildRowIndex = () => {
		const map = this.#rowIndexById;
		map.clear();

		const records = this.#parent.rawRecords || [];
		const ROWID_IDX = NINE_TABLE.META.INDEX.ROWID;

		for (let i = 0; i < records.length; i++) {
			const meta = records[i]?.m?._;
			if (!meta) continue;
			map.set(meta[ROWID_IDX], records[i]);
		}

		this.#rowIndexDirty = false;
	};

	update = (updates, updateState = true) => {
		if (!Array.isArray(updates)) {
			updates = [updates];
		}
		if (updates.length === 0) return 0;

		if (this.#rowIndexDirty) {
			this.#rebuildRowIndex();
		}

		const fields = this.#host.fields.get();
		const fieldCount = fields.length;
		const STATE_IDX = NINE_TABLE.META.INDEX.ROW_STATE;
		const DELETE_STATE = NINE_TABLE.ROW_STATE.DELETE;
		const INSERT_STATE = NINE_TABLE.ROW_STATE.INSERT;
		const UPDATE_STATE = NINE_TABLE.ROW_STATE.UPDATE;

		// 1. rowid 기준 병합 (중복이 없을 때도 불필요한 객체 복사 최소화)
		const updateMap = new Map();
		for (let i = 0; i < updates.length; i++) {
			const item = updates[i];
			if (item == null || item.rowid == null) continue;

			const rowid = Number(item.rowid);
			if (!Number.isInteger(rowid)) continue;

			const prev = updateMap.get(rowid);
			if (!prev) {
				updateMap.set(rowid, item);
			} else {
				updateMap.set(rowid, Object.assign(prev, item));
			}
		}

		let updatedCount = 0;

		// 2. 대상 레코드만 직접 조회 (O(U) vs 기존 O(N))
		for (const [rowid, patch] of updateMap.entries()) {
			const record = this.#rowIndexById.get(rowid);
			const meta = record?.m?._;
			if (!record || !meta) continue;

			if (meta[STATE_IDX] === DELETE_STATE) continue;

			let changed = false;
			const values = record.v;

			for (let i = 0; i < fieldCount; i++) {
				const field = fields[i];
				if (!Object.prototype.hasOwnProperty.call(patch, field)) continue;

				const nextVal = patch[field];
				if (!Object.is(values[i], nextVal)) {
					values[i] = nextVal;
					changed = true;
				}
			}

			if (changed) {
				updatedCount++;
				if (updateState && meta[STATE_IDX] !== INSERT_STATE) {
					meta[STATE_IDX] = UPDATE_STATE;
				}
			}
		}

		if (updatedCount > 0) {
			setTimeout(() => {
				this.#invalidate();
			});
		}

		return updatedCount;
	};

	setValue = (rowid, colnm, value, updateState = true) => {

		rowid = parseInt(rowid, 10);
		const fields = this.#host.fields.get();
		const COL_IDX = fields.indexOf(colnm);
		if (COL_IDX < 0) return;

		const index = this.#getIndexFromRow(rowid);

		const records = this.#parent.rawRecords;
		const rowData = records[index];
		if (!rowData) return;

		const oldValue = rowData.v[COL_IDX];
		if (oldValue !== value && updateState && rowData.m._[NINE_TABLE.META.INDEX.ROW_STATE] !== NINE_TABLE.ROW_STATE.INSERT) {
			rowData.m._[NINE_TABLE.META.INDEX.ROW_STATE] = NINE_TABLE.ROW_STATE.UPDATE;
		}

		rowData.v[COL_IDX] = value;
	};

	getChangedData = (rowState) => {

		const records = this.#parent.rawRecords;

		if (rowState) {
			return this.#conv( records.filter(item => { return item.m._[NINE_TABLE.META.INDEX.ROW_STATE] === rowState; } ) );
		}
		else {
			return {
				C: this.#conv( records.filter(item => { return item.m._[NINE_TABLE.META.INDEX.ROW_STATE] === NINE_TABLE.ROW_STATE.INSERT; } ) ),
				U: this.#conv( records.filter(item => { return item.m._[NINE_TABLE.META.INDEX.ROW_STATE] === NINE_TABLE.ROW_STATE.UPDATE; } ) ),
				D: this.#conv( records.filter(item => { return item.m._[NINE_TABLE.META.INDEX.ROW_STATE] === NINE_TABLE.ROW_STATE.DELETE; } ) ),
			};
		}
	};

	#conv = (arr) => this.toJson(arr, true);
	/**
	#conv = (arr) => {
		if (!arr) return arr;

		const isSingle = !Array.isArray(arr);
		const targetArr = isSingle ? [arr] : arr;
		const fields = this.#host.fields.get();

		const result = targetArr.filter(o => !o.__ng?.deleted).map(o => {
			const t = {};
			fields.forEach((colnm, i) => {
				t[colnm] = o.v ? o.v[i] : o[colnm];
			});
			t.__ng = o.__ng;
			return t;
		});

		return isSingle ? result[0] : result;
	}; */
}
