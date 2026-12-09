import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const FORCE = process.argv.includes('--force');
const MAX_AGE_MS = 0; // 0이면 만료 없음. 예: 7 * 24 * 60 * 60 * 1000 (7일)

const COUNT = Number(process.argv[2] || 1000000);
const OUT_TARGET = path.resolve(process.argv[3] || 'public/json/example-data.json');
const CHUNK_SIZE = Number(process.argv[4] || 0); // 0이면 단일 파일, 예: 100000이면 10만 건 단위 청크 + 매니페스트

const SEXES = ['M', 'F'];
const STATUSES = ['', 'C', 'W'];
const ORG_TREE = [
	{
		COMPANY: 'NINE',
		departs: [
			{ dept: 'A', teams: ['A1', 'A2'] }, // Planning
			{ dept: 'B', teams: ['B1', 'B2'] }, // Development
		],
	},
	{
		COMPANY: 'LAB',
		departs: [
			{ dept: 'C', teams: ['C1', 'C2'] }, // Design
			{ dept: 'D', teams: ['D1', 'D2'] }, // Marketing
		],
	},
	{
		COMPANY: 'CORE',
		departs: [
			{ dept: 'E', teams: ['E1', 'E2'] }, // Sales
			{ dept: 'F', teams: ['F1', 'F2'] }, // HR
		],
	},
];
const DEPART2_LIST = ['', 'G1', 'G2', 'G3'];
const COLOR3_CODES = [
	'#0000ff', '#000000', '#808080', '#c0c0c0', '#ffff00', '#ffa500', '#800080', '#ffc0cb',
	'#a52a2a', '#00ffff', '#800000', '#008000', '#000080', '#808000', '#ffd700', '#4b0082',
	'#ee82ee', '#40e0d0', '#faebd7', '#f5f5dc',
];
const AMT_RANGES = [
	[100000, 100000000, 10000],
	[500000, 50000000, 10000],
	[1000000, 300000000, 50000],
];
const FIRST_NAMES = [
	'James', 'John', 'Robert', 'Michael', 'William', 'David', 'Richard', 'Joseph', 'Thomas', 'Charles',
	'Mary', 'Patricia', 'Jennifer', 'Linda', 'Elizabeth', 'Barbara', 'Susan', 'Jessica', 'Sarah', 'Karen',
	'Daniel', 'Matthew', 'Anthony', 'Mark', 'Donald', 'Steven', 'Paul', 'Andrew', 'Joshua', 'Kenneth',
];
const LAST_NAMES = [
	'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez',
	'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin',
	'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson',
];
const CHARS_62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

let seed = 20261128;
const randInt = (max) => {
	seed = (seed * 1664525 + 1013904223) >>> 0;
	return seed % max;
};

const lpad = (val, len = 2, pad = '0') => String(val).padStart(len, pad);

const randomAmount = (min, max, step) => {
	const steps = Math.floor((max - min) / step);
	return randInt(steps) * step + min;
};

const randomHexColor = () =>
	`#${lpad(randInt(255).toString(16), 2)}${lpad(randInt(255).toString(16), 2)}${lpad(randInt(255).toString(16), 2)}`;

const randomString = (len) => {
	let out = '';
	for (let i = 0; i < len; i++) {
		out += CHARS_62[randInt(CHARS_62.length)];
	}
	return out;
};

const randomRemark = () => {
	const lines = [];
	const lineCount = randInt(5);
	for (let i = 0; i < lineCount; i++) {
		const wordCount = randInt(5) + 2;
		const words = [];
		for (let j = 0; j < wordCount; j++) {
			words.push(randomString(randInt(5) + 5));
		}
		lines.push(words.join(' '));
	}
	return lines.join('\n');
};

function getOrgByIndex(i) {
	const teamBlock = 10;
	const deptBlock = teamBlock * 2;
	const companyBlock = deptBlock * 2;

	const compObj = ORG_TREE[Math.floor(i / companyBlock) % ORG_TREE.length];
	const deptObj = compObj.departs[Math.floor((i % companyBlock) / deptBlock) % compObj.departs.length];
	const team = deptObj.teams[Math.floor((i % deptBlock) / teamBlock) % deptObj.teams.length];

	return {
		COMPANY: compObj.COMPANY,
		depart: deptObj.dept,
		depart1: team,
	};
}

function buildRow(i) {
	const name = [4, 13, 100].includes(i)
		? 'nandoo'
		: `${FIRST_NAMES[randInt(FIRST_NAMES.length)]} ${LAST_NAMES[randInt(LAST_NAMES.length)]}`;

	const year = randInt(60) + 1950;
	const month = lpad(randInt(12) + 1, 2);
	const day = lpad(randInt(28) + 1, 2);
	const hour = lpad(randInt(23) + 1, 2);
	const minute = lpad(randInt(59) + 1, 2);
	const week = lpad(randInt(52) + 1, 2);
	const { COMPANY, depart, depart1 } = getOrgByIndex(i);

	const row = {
		ORDER: i + 1,
		COMPANY,
		NAME: name,
		PIC: `images/pic/pic_${randInt(20)}.jpg`,
		SEX: SEXES[randInt(SEXES.length)],
		AGE: 20 + randInt(80),
		TEL: `010-****-${1000 + randInt(9000)}`,
		EMAIL: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || `member${i + 1}`}${i > 0 ? `.${i}` : ''}@example.com`,
		COLOR1: randomHexColor(),
		COLOR2: randomHexColor(),
		COLOR3: COLOR3_CODES[randInt(COLOR3_CODES.length)],
		STATUS: STATUSES[randInt(STATUSES.length)],
		DEPART: depart,
		DEPART1: depart1,
		DEPART2: DEPART2_LIST[randInt(DEPART2_LIST.length)],
		BIRTH_YMD: `${year}-${month}-${day}`,
		BIRTH_DT: `${year}-${month}-${day}T${hour}:${minute}`,
		M: `${year}-${month}`,
		W: `${year}-W${week}`,
		T: `${hour}:${minute}`,
		RMK: '',
		RMK1: randomRemark(),
		RMK2: randomRemark(),
	};

	for (let m = 1; m <= 12; m++) {
		const [min, max, step] = AMT_RANGES[(m - 1) % AMT_RANGES.length];
		row[`REC${m}`] = randInt(101);
		row[`AMT${m}`] = randomAmount(min, max, step);
		row[`O_AMT${m}`] = randomAmount(min, max, step);
		row[`N_AMT${m}`] = randomAmount(min, max, step);
	}

	for (let k = 1; k <= 3; k++) {
		const monArr = [];
		for (let m = 0; m < 12; m++) {
			monArr.push(randInt(101));
		}
		row[`MON${k}`] = monArr.join(',');
	}

	return row;
}

async function writeJsonSlice(filePath, startIdx, sliceCount) {
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	const stream = fs.createWriteStream(filePath, { encoding: 'utf8', highWaterMark: 1024 * 1024 });

	let streamError = null;
	const onError = (err) => {
		streamError = err;
	};
	stream.once('error', onError);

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

		const BATCH_SIZE = 2000;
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
		stream.off('error', onError);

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
		if (/^random_part_\d+\.json$/.test(entry.name) && !activeFileSet.has(entry.name)) {
			fs.unlinkSync(path.join(outDir, entry.name));
		}
	}
}

function isChunkCacheValid(manifestPath, outDir, count, chunkSize) {
	if (FORCE) return false;
	if (!fs.existsSync(manifestPath)) return false;

	let manifest;
	try {
		manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
	} catch {
		return false;
	}

	if (
		manifest?.mode !== 'chunked' ||
		manifest?.totalCount !== count ||
		manifest?.chunkSize !== chunkSize ||
		!Array.isArray(manifest?.files) ||
		manifest.files.length === 0
	) {
		return false;
	}

	const scriptMtime = fs.statSync(SCRIPT_PATH).mtimeMs;
	const manifestMtime = fs.statSync(manifestPath).mtimeMs;
	if (manifestMtime < scriptMtime) return false;

	if (MAX_AGE_MS > 0 && Date.now() - manifestMtime > MAX_AGE_MS) {
		return false;
	}

	for (const fileName of manifest.files) {
		const partPath = path.join(outDir, fileName);
		if (!fs.existsSync(partPath)) return false;
		const partStat = fs.statSync(partPath);
		if (partStat.size === 0 || partStat.mtimeMs < scriptMtime) {
			return false;
		}
	}

	return true;
}

function isSingleCacheValid(targetPath, count) {
	if (FORCE) return false;
	if (!fs.existsSync(targetPath)) return false;

	const scriptMtime = fs.statSync(SCRIPT_PATH).mtimeMs;
	const stat = fs.statSync(targetPath);
	if (stat.size === 0 || stat.mtimeMs < scriptMtime) return false;

	if (MAX_AGE_MS > 0 && Date.now() - stat.mtimeMs > MAX_AGE_MS) {
		return false;
	}

	try {
		const parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
		return Array.isArray(parsed) && parsed.length === count;
	} catch {
		return false;
	}
}

async function generateRandomDataJson() {
	if (!Number.isInteger(COUNT) || COUNT <= 0) {
		throw new Error(`Invalid COUNT argument: ${process.argv[2]}`);
	}
	if (CHUNK_SIZE < 0 || !Number.isInteger(CHUNK_SIZE)) {
		throw new Error(`Invalid CHUNK_SIZE argument: ${process.argv[4]}`);
	}

	console.time(`generate-random-json (${COUNT})`);

	if (CHUNK_SIZE > 0) {
		const outDir = OUT_TARGET.endsWith('.json') ? path.dirname(OUT_TARGET) : OUT_TARGET;
		const manifestPath = OUT_TARGET.endsWith('.json')
			? OUT_TARGET
			: path.join(outDir, 'example-data.json');

		if (isChunkCacheValid(manifestPath, outDir, COUNT, CHUNK_SIZE)) {
			console.log(`Skip generation: valid chunked data already exists (${manifestPath})`);
			return;
		}

		fs.mkdirSync(outDir, { recursive: true });

		const files = [];
		let offset = 0;
		let part = 0;

		while (offset < COUNT) {
			const sliceCount = Math.min(CHUNK_SIZE, COUNT - offset);
			const fileName = `random_part_${part}.json`;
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

		console.timeEnd(`generate-random-json (${COUNT})`);
		console.log(`Saved manifest: ${manifestPath}`);
		console.log(`Saved ${files.length} chunks in: ${outDir}`);
		return;
	}

	if (isSingleCacheValid(OUT_TARGET, COUNT)) {
		console.log(`Skip generation: valid single JSON already exists (${OUT_TARGET})`);
		return;
	}

	await writeJsonSlice(OUT_TARGET, 0, COUNT);
	console.timeEnd(`generate-random-json (${COUNT})`);
	console.log(`Saved: ${OUT_TARGET}`);
}

generateRandomDataJson().catch((err) => {
	console.error(err);
	process.exit(1);
});