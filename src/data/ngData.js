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
		//return rawRecords;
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

		arr.extract = (colnm) => {
			const idx = this.#host.fields.indexOf(colnm);
			if (idx === -1) return [];

			return arr
				.filter(r => r && (r.v || r.record?.v))
				.map(r => {
					const rowValues = r.v || r.record?.v;
					return rowValues ? rowValues[idx] : undefined;
				});
		};

		return arr;
	};

	getColumnType = (colnm) => {

		const rawRecords = this.#parent.rawRecords || [];
		const colIdx = this.#host.fields.indexOf(colnm);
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

	getArray2 = () => {
		return this.#parent.rawRecords;
	}

	getArray = (at, colnm) => {
		const validRecords = this.#getValidRecords();

		if (at === undefined || at === null) {
			return this.enhanceArray(validRecords);
			//return validRecords; // 변환 없이 배열 그대로 반환 (렌더링 최적화)
		}

		if (at < 0 || at >= validRecords.length) return null;

		const targetRecord = validRecords[at];

		if (colnm != null) {
			const idx = this.#host.fields.indexOf(colnm);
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

		if (colnm != null) {
			const idx = this.#host.fields.indexOf(colnm);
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

	#invalidate = () => {
		//console.trace("invalidate");

		this.#host.shadowRoot
			.querySelectorAll("nine-table-sheet")
			.forEach(sheet => sheet.invalidate());

		requestAnimationFrame(() => {
			this.#host.shadowRoot
				.querySelector("nine-table-sheets-footer")
				?.refresh();
		});
	};


	/**
	 * 필드 배열과 2차원 행 배열로 데이터를 교체합니다.
	 * 기존 fields를 초기화한 뒤 새 fields로 세팅하므로 매핑/복사 없이 바로 적재합니다.
	 * @param {string[]} fields - 행 데이터 열 순서와 일치하는 필드명 배열
	 * @param {Array<Array<*>>} rows - 2차원 배열 데이터
	 * @param {object} [options] - { sort, filter, useExpr, copy }
	 */
	set = (dataSource, options = {}) => {
		const {
			fields = null,
			sort = null,
			filter = null,
			useExpr = true,
			copy = false
		} = options || {};

		return new Promise((resolve, reject) => {
			const loadData = () => {
				this.#host.loading = true;

				try {
					const isArrayDS = Array.isArray(dataSource);
					const is2DArray = isArrayDS && dataSource.length > 0 && Array.isArray(dataSource[0]);

					if (is2DArray && (!Array.isArray(fields) || fields.length === 0)) {
						throw new Error("set(): 2D array data requires options.fields");
					}

					// 1. 레코드/뷰/인덱스 초기화
					this.clear(false);

					let rowCount = 0;

					// 2. 데이터 적재 분기
					if (is2DArray) {
						// [Fast Path] 2차원 배열: 전달된 fields를 앞(0..N-1)에 고정, 기존 필드는 중복 제외 후 뒤에 부착
						const fieldsApi = this.#host.fields;
						const existingFields = typeof fieldsApi.get === "function" ? fieldsApi.get() : [];
						const mergedFields = [];
						const seen = new Set();

						for (const f of fields) {
							if (!f || seen.has(f)) continue;
							seen.add(f);
							mergedFields.push(f);
						}

						for (const f of existingFields) {
							if (!f || seen.has(f)) continue;
							seen.add(f);
							mergedFields.push(f);
						}

						if (typeof fieldsApi.replace === "function") {
							fieldsApi.replace(mergedFields);
						} else {
							if (typeof fieldsApi.clear === "function") fieldsApi.clear();
							fieldsApi.add(mergedFields);
						}

						rowCount = dataSource.length;
						const processedArr = new Array(rowCount);
						const ROW_STATE_EMPTY = NINE_TABLE.ROW_STATE.EMPTY;

						for (let i = 0; i < rowCount; i++) {
							const row = dataSource[i];
							const values = Array.isArray(row)
								? (copy ? row.slice() : row)
								: [];

							processedArr[i] = {
								v: values,
								m: { _: [this.nextId, ROW_STATE_EMPTY, [], []] }
							};
						}

						this.#parent.rawRecords = processedArr;
						this.#cacheCount = rowCount;
						this.#rowIndexDirty = true;

						/**
						this.#host.dispatchEvent(
							new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
								bubbles: true,
								detail: {
									target: this.#host,
									rowId: rowCount > 0 ? processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID] : null
								}
							})
						); */

						this.#emitDataMutation(NINE_TABLE.EVENT.ROW_ADDED, {
							target: this.#host,
							rowId: rowCount > 0 ? processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID] : null
						});
					} else {
						// [기존 경로] JSON 객체 또는 객체 배열 (빈 배열 포함)
						if (!isArrayDS || dataSource.length > 0) {
							this.add(dataSource, false, false);
							rowCount = this.#cacheCount;
						}
					}

					// 3. 필터 / 정렬 적용 (filter가 sort보다 먼저)
					const sheet = this.#host.sheet?.();

					if (filter) {
						if (typeof filter === "string") {
							sheet.filtering.apply(filter, undefined, false, { invalidate: false });
						} else if (typeof filter === "object") {
							sheet.filtering.set(filter, { invalidate: false });
						}
					}

					if (sort && (!Array.isArray(sort) || sort.length > 0) && sheet?.sorting) {
						sheet.sorting.apply(sort, undefined, { useExpr, invalidate: false });
					}

					// 4. 화면 갱신
					this.#invalidate();
					this.#host.loading = false;
					resolve(rowCount);
				} catch (error) {
					this.#host.loading = false;
					reject(error);
				}
			};

			if (this.#host.loaded) {
				loadData();
			} else {
				this.#host.addEventListener(NINE_TABLE.EVENT.LOAD, loadData, { once: true });
			}
		});
	};


	get nextId() {
		return this.#nextId++;
	}




	#getDefaultMeta = (rowid = 0) => {

		return {
			//rowState: ngData.ROW_STATE.EMPTY,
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
	 * 내부 레코드({ v: [...], m: { _: [...] } }) 또는 레코드 배열을 JSON 객체로 변환
	 * @param {object|Array} arr - 단일 레코드 또는 레코드 배열
	 * @param {boolean} includeMeta - 메타(m) 포함 여부 (기본: false, 순수 JSON)
	 * @param {boolean} includeDeleted - 삭제 상태(DELETE) 레코드 포함 여부 (기본: false)
	 */
	toJson = (arr, includeMeta = false, includeDeleted = false) => {
		if (!arr) return arr;

		const isSingle = !Array.isArray(arr);
		const targetArr = isSingle ? [arr] : arr;
		const fields = this.#host.fields.get();

		const result = targetArr
			.filter(o => o && (includeDeleted || o.m?._?.[NINE_TABLE.META.INDEX.ROW_STATE] !== NINE_TABLE.ROW_STATE.DELETE))
			.map(o => {
				const obj = {};
				for (let i = 0; i < fields.length; i++) {
					const colnm = fields[i];
					obj[colnm] = o.v ? o.v[i] : o[colnm];
				}

				if (includeMeta && o.m?._) {
					const metaArr = o.m._;
					obj.meta = {
						rowId: metaArr[NINE_TABLE.META.INDEX.ROWID],
						rowState: metaArr[NINE_TABLE.META.INDEX.ROW_STATE],
						//filter: Array.isArray(metaArr[META_IDX.FILTER]) ? metaArr[META_IDX.FILTER].slice() : metaArr[META_IDX.FILTER],
						//group: Array.isArray(metaArr[META_IDX.GROUP]) ? metaArr[META_IDX.GROUP].slice() : metaArr[META_IDX.GROUP],
					};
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


	/**
	 * 단일 객체/객체 배열 또는 2차원 배열을 추가합니다.
	 * @param {object|Array<object>|Array<Array<*>>} dataSource
	 * @param {boolean} [updateState=true] - true면 INSERT, false면 EMPTY
	 * @param {boolean} [invalidate=true] - 화면 갱신 여부
	 * @param {object} [options] - { copy: false } (2차원 배열일 때 행 배열 복사 여부)
	 */
	add = (dataSource, updateState = true, invalidate = true, options = {}) => {
		if (dataSource === undefined) {
			return -1;
		}

		const { copy = false, count = 0, defaults = null } = options || {};
		const ROWID_IDX = NINE_TABLE.META.INDEX.ROWID;
		const rowState = updateState
			? NINE_TABLE.ROW_STATE.INSERT
			: NINE_TABLE.ROW_STATE.EMPTY;

		const isArrayDS = Array.isArray(dataSource);
		const isRepeatEmpty = isArrayDS && dataSource.length === 0 && count > 0;
		if (isArrayDS && dataSource.length === 0 && !isRepeatEmpty) {
			return -1;
		}

		const current = this.#parent.rawRecords;
		const hasCurrent = Array.isArray(current) && current.length > 0;
		const baseLen = hasCurrent ? current.length : 0;

		let addLen = 0;
		let firstRowId = 0;

		if (isRepeatEmpty) {
			// [Fast Path - Repeat] 빈 배열 + count: 행 배열 생성/복제 생략
			addLen = count;
			const target = hasCurrent ? current : new Array(addLen);
			if (hasCurrent) target.length = baseLen + addLen;

			const baseRow = Array.isArray(defaults) ? defaults : [];
			for (let i = 0; i < addLen; i++) {
				const id = this.nextId;
				if (i === 0) firstRowId = id;
				target[baseLen + i] = {
					v: copy ? baseRow.slice() : baseRow,
					m: { _: [id, rowState, [], []] }
				};
			}

			if (!hasCurrent) this.#parent.rawRecords = target;
		} else {
			const is2DArray =
				isArrayDS &&
				(Array.isArray(dataSource[0]) || dataSource[0] === undefined);

			if (is2DArray) {
				// [Fast Path] 2차원 배열: #json2Array, new Function, #defaultInsert 이중 순회 생략
				addLen = dataSource.length;
				const target = hasCurrent ? current : new Array(addLen);
				if (hasCurrent) target.length = baseLen + addLen;

				if (copy) {
					for (let i = 0; i < addLen; i++) {
						const row = dataSource[i];
						const id = this.nextId;
						if (i === 0) firstRowId = id;
						target[baseLen + i] = {
							v: Array.isArray(row) ? row.slice() : [],
							m: { _: [id, rowState, [], []] }
						};
					}
				} else {
					for (let i = 0; i < addLen; i++) {
						const row = dataSource[i];
						const id = this.nextId;
						if (i === 0) firstRowId = id;
						target[baseLen + i] = {
							v: Array.isArray(row) ? row : [],
							m: { _: [id, rowState, [], []] }
						};
					}
				}

				if (!hasCurrent) this.#parent.rawRecords = target;
			} else {
				// [기존 경로] JSON 객체 또는 객체 배열
				const arr = this.#json2Array(dataSource);
				addLen = arr.length;
				if (addLen === 0) return -1;

				for (let i = 0; i < addLen; i++) {
					const id = this.nextId;
					if (i === 0) firstRowId = id;
					arr[i].m = { _: [id, rowState, [], []] };
				}

				if (!hasCurrent) {
					this.#parent.rawRecords = arr;
				} else {
					current.length = baseLen + addLen;
					for (let i = 0; i < addLen; i++) {
						current[baseLen + i] = arr[i];
					}
				}
			}
		}

		this.#cacheCount += addLen;
		this.#rowIndexDirty = true;

		if (invalidate) {
			this.#invalidate();
		}

		/**
		this.#host.dispatchEvent(
			new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
				bubbles: true,
				detail: {
					target: this.#host,
					rowid: firstRowId
				}
			})
		); */
		this.#emitDataMutation(NINE_TABLE.EVENT.ROW_ADDED, {
			target: this.#host,
			rowId: firstRowId
		});

		return this.count() - 1;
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
		//trace.log(dataSource);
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

		/**
		this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
			bubbles: true,
			detail: { target: this.#host, rowid: processedArr.length > 0 ? processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID] : null }
		})); */
		this.#emitDataMutation(NINE_TABLE.EVENT.ROW_ADDED, {
			target: this.#host,
			rowId: processedArr.length > 0 ? processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID] : null
		});

		return processedArr[0].m._[NINE_TABLE.META.INDEX.ROWID]; // 삽입된 실제 배열 인덱스 반환
	};

	copy = (v, updateState = true, invalidate = true) => {
		const rawList = Array.isArray(v) ? v : [v];
		if (rawList.length === 0) return 0;

		const ROWID_IDX = NINE_TABLE.META.INDEX.ROWID;
		const STATE_IDX = NINE_TABLE.META.INDEX.ROW_STATE;
		const DELETE_STATE = NINE_TABLE.ROW_STATE.DELETE;
		const INSERT_STATE = NINE_TABLE.ROW_STATE.INSERT;

		// 1. 복사 대상 rowid Set
		const targetIds = new Set();
		for (let i = 0; i < rawList.length; i++) {
			const id = parseInt(rawList[i], 10);
			if (!Number.isNaN(id)) targetIds.add(id);
		}
		if (targetIds.size === 0) return 0;

		const records = this.#parent.rawRecords || [];
		const copied = [];

		// 2. 원본 레코드 순회하며 복제본 생성
		for (let i = 0; i < records.length; i++) {
			const record = records[i];
			const meta = record?.m?._;
			if (!meta) continue;
			if (meta[STATE_IDX] === DELETE_STATE) continue;
			if (!targetIds.has(meta[ROWID_IDX])) continue;

			const newRowid = this.nextId;
			const newMeta = this.#getDefaultMeta(newRowid);
			if (updateState) newMeta._[STATE_IDX] = INSERT_STATE;

			copied.push({
				v: record.v.slice(),
				m: newMeta
			});
		}

		if (copied.length === 0) return 0;

		// 3. rawRecords 끝에 이어 붙이기 (복제 없이 in-place 확장)
		const baseLen = records.length;
		records.length = baseLen + copied.length;
		for (let i = 0; i < copied.length; i++) {
			records[baseLen + i] = copied[i];
		}

		this.#cacheCount += copied.length;
		this.#rowIndexDirty = true;

		if (invalidate) {
			this.#invalidate();
		}

		/**
		this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_ADDED, {
			bubbles: true,
			detail: {
				target: this.#host,
				rowid: copied[0].m._[ROWID_IDX]
			}
		})); */
		this.#emitDataMutation(NINE_TABLE.EVENT.ROW_ADDED, {
			target: this.#host,
			rowId: copied[0].m._[ROWID_IDX]
		});

		return copied.length;
	};

	remove = (v) => {
		const rawList = Array.isArray(v) ? v : [v];
		if (rawList.length === 0) return 0;

		const ROWID_IDX = NINE_TABLE.META.INDEX.ROWID;
		const STATE_IDX = NINE_TABLE.META.INDEX.ROW_STATE;
		const INSERT_STATE = NINE_TABLE.ROW_STATE.INSERT;
		const DELETE_STATE = NINE_TABLE.ROW_STATE.DELETE;

		const targetIds = new Set();
		for (let i = 0; i < rawList.length; i++) {
			const id = typeof rawList[i] === "number" ? rawList[i] : parseInt(rawList[i], 10);
			if (!Number.isNaN(id)) targetIds.add(id);
		}
		if (targetIds.size === 0) return 0;

		const records = this.#parent.rawRecords;
		const len = records.length;
		let removedCount = 0;
		let hasInsertedMatch = false;

		// 1차 패스: 마킹 및 INSERT 삭제 여부만 확인 (배열 복사 없음)
		for (let i = 0; i < len; i++) {
			const meta = records[i]?.m?._;
			if (!meta) continue;

			const rowid = meta[ROWID_IDX];
			if (!targetIds.has(rowid)) continue;

			const state = meta[STATE_IDX];
			if (state === INSERT_STATE) {
				hasInsertedMatch = true;
				removedCount++;
			} else if (state !== DELETE_STATE) {
				meta[STATE_IDX] = DELETE_STATE;
				removedCount++;
			}
		}

		if (removedCount === 0) return 0;

		// 2차 패스: INSERT 행이 실제로 지워졌을 때만 compact 배열 생성
		if (hasInsertedMatch) {
			const nextRecords = [];
			for (let i = 0; i < len; i++) {
				const record = records[i];
				const meta = record?.m?._;
				if (meta && meta[STATE_IDX] === INSERT_STATE && targetIds.has(meta[ROWID_IDX])) {
					continue;
				}
				nextRecords.push(record);
			}
			this.#parent.rawRecords = nextRecords;
		}

		this.#rowIndexDirty = true;
		this.#resetCount();
		this.#invalidate();

		/**
		this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_REMOVED, {
			bubbles: true,
			detail: { target: this.#host, rowId: targetIds.values().next().value ?? null }
		})); */

		this.#emitDataMutation(NINE_TABLE.EVENT.ROW_REMOVED, {
			target: this.#host,
			rowId: targetIds.values().next().value ?? null
		});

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

		// 1. rowId 기준 병합 (중복이 없을 때도 불필요한 객체 복사 최소화)
		const updateMap = new Map();
		for (let i = 0; i < updates.length; i++) {
			const item = updates[i];
			if (item == null || item.rowId == null) continue;

			const rowId = Number(item.rowId);
			if (!Number.isInteger(rowId)) continue;

			const prev = updateMap.get(rowId);
			if (!prev) {
				updateMap.set(rowId, item);
			} else {
				updateMap.set(rowId, Object.assign(prev, item));
			}
		}

		let updatedCount = 0;

		// 2. 대상 레코드만 직접 조회 (O(U) vs 기존 O(N))
		for (const [rowId, patch] of updateMap.entries()) {
			const record = this.#rowIndexById.get(rowId);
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

		// update() 안 — setTimeout(() => { this.#invalidate(); }); 직전/직후
		if (updatedCount > 0) {
			setTimeout(() => {
				this.#invalidate();

				/**
				this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.ROW_UPDATED ?? 'row-updated', {
					bubbles: true,
					detail: { target: this.#host, count: updatedCount }
				})); */
				this.#emitDataMutation(NINE_TABLE.EVENT.ROW_UPDATED, {
					target: this.#host,
					count: updatedCount
				});
			});
		}

		return updatedCount;
	};

	setValue = (rowid, colnm, value, updateState = true, invalidate = true) => {
		rowid = parseInt(rowid, 10);
		const COL_IDX = this.#host.fields.indexOf(colnm);
		if (COL_IDX < 0) return;

		if (this.#rowIndexDirty) {
			this.#rebuildRowIndex();
		}

		const rowData = this.#rowIndexById.get(rowid);
		if (!rowData) return;

		const oldValue = rowData.v[COL_IDX];
		if (Object.is(oldValue, value)) return;

		rowData.v[COL_IDX] = value;

		if (
			updateState &&
			rowData.m._[NINE_TABLE.META.INDEX.ROW_STATE] !== NINE_TABLE.ROW_STATE.INSERT
		) {
			rowData.m._[NINE_TABLE.META.INDEX.ROW_STATE] = NINE_TABLE.ROW_STATE.UPDATE;

			this.#emitDataMutation(NINE_TABLE.EVENT.ROW_UPDATED, {
				target: this.#host,
				count: 1
			});
		}

		if (invalidate) {
			this.#invalidate();
		}
	};

	#emitDataMutation(detailEvent, detail, emitSummary = true) {
		this.#host.dispatchEvent(new CustomEvent(detailEvent, {
			bubbles: true,
			detail
		}));

		if (emitSummary) {
			this.#host.dispatchEvent(new CustomEvent(NINE_TABLE.EVENT.DATA_CHANGED, {
				bubbles: true,
				detail: {
					target: this.#host,
					type: detailEvent,
					...detail
				}
			}));
		}
	}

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
