import fs from 'node:fs';
import path from 'node:path';

const COUNT = Number(process.argv[2] || 1000000);
const OUT_FILE = process.argv[3] || path.resolve('public/data/example-data.csv');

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

// 풀(Pool)을 두어 이름·전화번호·패턴 조합 비용을 줄임
const POOL_SIZE = 2000;
const namePool = Array.from({ length: POOL_SIZE }, (_, idx) => {
	if ([4, 13, 100].includes(idx)) return 'nandoo';
	return `${FIRST_NAMES[randInt(FIRST_NAMES.length)]} ${LAST_NAMES[randInt(LAST_NAMES.length)]}`;
});

const headers = [
	'ORDER', 'NAME', 'PIC', 'SEX', 'AGE', 'TEL', 'EMAIL', 'STATUS', 'DEPART',
	...Array.from({ length: 31 }, (_, i) => `D${i + 1}`),
	'D_CSV',
];

async function generateCsv() {
	fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
	const stream = fs.createWriteStream(OUT_FILE, { encoding: 'utf8', highWaterMark: 1024 * 1024 });

	const writeChunk = (chunk) =>
		new Promise((resolve, reject) => {
			if (stream.write(chunk)) {
				resolve();
			} else {
				stream.once('drain', resolve);
				stream.once('error', reject);
			}
		});

	console.time(`generate-csv (${COUNT})`);
	await writeChunk(`${headers.join(',')}\n`);

	const BATCH_SIZE = 5000;
	let buffer = '';

	for (let i = 0; i < COUNT; i++) {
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

		const days = new Array(31);
		for (let d = 0; d < 31; d++) {
			days[d] = SHIFTS[randInt(SHIFTS.length)];
		}
		// D_CSV에 콤마가 들어가므로 CSV 필드 이스케이프 처리
		const dCsv = `"${days.join(',')}"`;

		buffer += `${order},${name},${pic},${sex},${age},${tel},${email},${status},${depart},${days.join(',')},${dCsv}\n`;

		if ((i + 1) % BATCH_SIZE === 0) {
			await writeChunk(buffer);
			buffer = '';
		}
	}

	if (buffer.length > 0) {
		await writeChunk(buffer);
	}

	await new Promise((resolve, reject) => {
		stream.end(() => resolve());
		stream.once('error', reject);
	});

	console.timeEnd(`generate-csv (${COUNT})`);
	console.log(`Saved: ${OUT_FILE}`);
}

generateCsv().catch((err) => {
	console.error(err);
	process.exit(1);
});