import fs from 'node:fs';
import path from 'node:path';

const COUNT = Number(process.argv[2] || 1000000);
const OUT_TARGET = path.resolve(process.argv[3] || 'public/json2/example-data.json');
const CHUNK_SIZE = Number(process.argv[4] || 0); // 0이면 단일 파일, 예: 100000이면 청크 + 매니페스트 생성

const SHIFTS = ['D', 'E', 'N', 'O', 'V', 'S'];
const SEXES = ['M', 'F'];
const STATUSES = ['', 'C', 'W'];
const DEPARTS = ['', 'A', 'B', 'C', 'D', 'E', 'F'];
const FIRST_NAMES = [
	'James', 'John', 'Robert', 'Michael', 'William', 'David', 'Richard', 'Joseph', 'Thomas', 'Charles',
	'Mary', 'Patricia', 'Jennifer', 'Linda', 'Elizabeth', 'Barbara', 'Susan', 'Jessica', 'Sarah', 'Karen',
];
const LAST_NAMES = [
	'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez',
	'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin',
];

// 빠른 결정적 난수 (시드 기반)
let seed = 20261128;
const randInt = (max) => {
	seed = (seed * 1664525 + 1013904223) >>> 0;
	return seed % max;
};

// 풀(Pool)을 두어 이름 조합 비용을 줄임
const POOL_SIZE = 2000;
const namePool = Array.from({ length: POOL_SIZE }, (_, idx) => {
	if ([4, 13, 100].includes(idx)) return 'nandoo';
	return `${FIRST_NAMES[randInt(FIRST_NAMES.length)]} ${LAST_NAMES[randInt(LAST_NAMES.length)]}`;
});

function buildRow(i) {
	const order = i + 1;
	const poolIdx = i % POOL_SIZE;
	const name = namePool[poolIdx];
	const pic = `images/pic/pic_${randInt(20)}.jpg`;
	const sex = SEXES[randInt(SEXES.length)];
	const age = 20 + randInt(80);
	const tel = `010-****-${1000 + randInt(9000)}`;
	const emailSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || `member${order}`;
	const email = `${emailSlug}.${order}@example.com`;
	const status = STATUSES[randInt(STATUSES.length)];
	const depart = DEPARTS[randInt(DEPARTS.length)];

	const row = {
		ORDER: order,
		NAME: name,
		PIC: pic,
		SEX: sex,
		AGE: age,
		TEL: tel,
		EMAIL: email,
		STATUS: status,
		DEPART: depart,
	};

	const days = new Array(31);
	for (let d = 0; d < 31; d++) {
		const val = SHIFTS[randInt(SHIFTS.length)];
		row[`D${d + 1}`] = val;
		days[d] = val;
	}
	row.D_CSV = days.join(',');

	return row;
}

async function writeJsonSlice(filePath, startIdx, sliceCount) {
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	const stream = fs.createWriteStream(filePath, { encoding: 'utf8', highWaterMark: 1024 * 1024 });

	let streamError = null;
	const onStreamError = (err) => {
		streamError = err;
	};
	stream.once('error', onStreamError);

	const writeChunk = (chunk) =>
		new Promise((resolve, reject) => {
			if (streamError) {
				reject(streamError);
				return;
			}
			if (stream.write(chunk)) {
				resolve();
			} else {
				const onDrain = () => {
					cleanup();
					resolve();
				};
				const onWriteError = (err) => {
					cleanup();
					reject(err);
				};
				const cleanup = () => {
					stream.off('drain', onDrain);
					stream.off('error', onWriteError);
				};
				stream.once('drain', onDrain);
				stream.once('error', onWriteError);
			}
		});

	try {
		await writeChunk('[\n');

		const BATCH_SIZE = 5000;
		let buffer = '';

		for (let i = 0; i < sliceCount; i++) {
			const serialized = JSON.stringify(buildRow(startIdx + i));
			buffer += i === 0 ? serialized : `,\n${serialized}`;

			if ((i + 1) % BATCH_SIZE === 0) {
				await writeChunk(buffer);
				buffer = '';
			}
		}

		if (buffer.length > 0) {
			await writeChunk(buffer);
		}

		await writeChunk('\n]\n');
		stream.off('error', onStreamError);

		await new Promise((resolve, reject) => {
			stream.end((err) => (err ? reject(err) : resolve()));
		});
	} catch (err) {
		stream.destroy();
		throw err;
	}
}

function cleanupStaleParts(outDir, activeFileSet) {
	const entries = fs.readdirSync(outDir, { withFileTypes: true });
	for (const entry of entries) {
		if (!entry.isFile()) continue;
		if (/^shift_part_\d+\.json$/.test(entry.name) && !activeFileSet.has(entry.name)) {
			fs.unlinkSync(path.join(outDir, entry.name));
		}
	}
}

async function generateExampleDataJson() {
	if (!Number.isInteger(COUNT) || COUNT <= 0) {
		throw new Error(`Invalid COUNT argument: ${process.argv[2]}`);
	}
	if (!Number.isInteger(CHUNK_SIZE) || CHUNK_SIZE < 0) {
		throw new Error(`Invalid CHUNK_SIZE argument: ${process.argv[4]}`);
	}

	console.time(`generate-example-json (${COUNT})`);

	if (CHUNK_SIZE > 0) {
		const outDir = OUT_TARGET.endsWith('.json') ? path.dirname(OUT_TARGET) : OUT_TARGET;
		const manifestPath = OUT_TARGET.endsWith('.json')
			? OUT_TARGET
			: path.join(outDir, 'example-data.json');
		fs.mkdirSync(outDir, { recursive: true });

		const files = [];
		let offset = 0;
		let part = 0;

		while (offset < COUNT) {
			const sliceCount = Math.min(CHUNK_SIZE, COUNT - offset);
			const fileName = `shift_part_${part}.json`;
			await writeJsonSlice(path.join(outDir, fileName), offset, sliceCount);
			files.push(fileName);
			offset += sliceCount;
			part++;
		}

		cleanupStaleParts(outDir, new Set(files));

		fs.writeFileSync(
			manifestPath,
			JSON.stringify(
				{
					mode: 'chunked',
					totalCount: COUNT,
					chunkSize: CHUNK_SIZE,
					files,
				},
				null,
				2,
			),
		);

		console.timeEnd(`generate-example-json (${COUNT})`);
		console.log(`Saved manifest: ${manifestPath}`);
		console.log(`Saved ${files.length} chunks in: ${outDir}`);
		return;
	}

	await writeJsonSlice(OUT_TARGET, 0, COUNT);
	console.timeEnd(`generate-example-json (${COUNT})`);
	console.log(`Saved: ${OUT_TARGET}`);
}

generateExampleDataJson().catch((err) => {
	console.error(err);
	process.exit(1);
});