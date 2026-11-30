import fs from 'node:fs';
import path from 'node:path';

const COUNT = Number(process.argv[2] || 1000000);
const OUT_FILE = process.argv[3] || path.resolve('public/data/random_1m.csv');

const SEXES = ['M', 'F'];
const STATUSES = ['', 'C', 'W'];
const DEPARTS = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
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

const escapeCsvField = (value) => {
	const str = value === null || value === undefined ? '' : String(value);
	if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
};

const headers = [
	'ORDER', 'NAME', 'PIC', 'SEX', 'AGE', 'TEL', 'EMAIL',
	'COLOR1', 'COLOR2', 'COLOR3', 'STATUS', 'DEPART', 'DEPART1', 'DEPART2',
	'BIRTH_YMD', 'BIRTH_DT', 'M', 'W', 'T', 'RMK', 'RMK1', 'RMK2',
];

for (let m = 1; m <= 12; m++) {
	headers.push(`REC${m}`, `AMT${m}`, `O_AMT${m}`, `N_AMT${m}`);
}
headers.push('MON1', 'MON2', 'MON3');

async function generateRandomDataCsv() {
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

	console.time(`generate-random-csv (${COUNT})`);
	await writeChunk(`${headers.join(',')}\n`);

	const BATCH_SIZE = 5000;
	let buffer = '';

	for (let i = 0; i < COUNT; i++) {
		const order = i + 1;
		const name = [4, 13, 100].includes(i)
			? 'nandoo'
			: `${FIRST_NAMES[randInt(FIRST_NAMES.length)]} ${LAST_NAMES[randInt(LAST_NAMES.length)]}`;
		const pic = `images/pic/pic_${randInt(20)}.jpg`;
		const sex = SEXES[randInt(SEXES.length)];
		const age = 20 + randInt(80);
		const tel = `010-****-${1000 + randInt(9000)}`;
		const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || `member${order}`;
		const email = `${slug}${i > 0 ? `.${i}` : ''}@example.com`;
		const color1 = randomHexColor();
		const color2 = randomHexColor();
		const color3 = COLOR3_CODES[randInt(COLOR3_CODES.length)];
		const status = STATUSES[randInt(STATUSES.length)];
		const depart = DEPARTS[randInt(DEPARTS.length)];
		const depart1 = DEPARTS[randInt(DEPARTS.length)];
		const depart2 = DEPARTS[randInt(DEPARTS.length)];

		const year = randInt(60) + 1950;
		const month = lpad(randInt(12) + 1, 2);
		const day = lpad(randInt(28) + 1, 2);
		const hour = lpad(randInt(23) + 1, 2);
		const minute = lpad(randInt(59) + 1, 2);
		const week = lpad(randInt(52) + 1, 2);

		const birthYmd = `${year}-${month}-${day}`;
		const birthDt = `${year}-${month}-${day}T${hour}:${minute}`;
		const mVal = `${year}-${month}`;
		const wVal = `${year}-W${week}`;
		const tVal = `${hour}:${minute}`;
		const rmk = '';
		const rmk1 = escapeCsvField(randomRemark());
		const rmk2 = escapeCsvField(randomRemark());

		const fields = [
			order, escapeCsvField(name), pic, sex, age, tel, email,
			color1, color2, color3, status, depart, depart1, depart2,
			birthYmd, birthDt, mVal, wVal, tVal, rmk, rmk1, rmk2,
		];

		for (let m = 1; m <= 12; m++) {
			const [min, max, step] = AMT_RANGES[(m - 1) % AMT_RANGES.length];
			fields.push(
				randInt(101),
				randomAmount(min, max, step),
				randomAmount(min, max, step),
				randomAmount(min, max, step),
			);
		}

		for (let k = 0; k < 3; k++) {
			const monArr = [];
			for (let m = 0; m < 12; m++) {
				monArr.push(randInt(101));
			}
			fields.push(escapeCsvField(monArr.join(',')));
		}

		buffer += `${fields.join(',')}\n`;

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

	console.timeEnd(`generate-random-csv (${COUNT})`);
	console.log(`Saved: ${OUT_FILE}`);
}

generateRandomDataCsv().catch((err) => {
	console.error(err);
	process.exit(1);
});