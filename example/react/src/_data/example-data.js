const BASE_URL = import.meta.env.BASE_URL || '/';

const getAssetUrl = (relativePath) => {
    const cleanBase = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`;
    const cleanPath = relativePath.replace(/^\/+/, '');
    return `${cleanBase}${cleanPath}`;
};

const getRandomString = (len, an) => {
    an = an && an.toLowerCase();
    var s = "", min = an == "a" ? 10 : 0, max = an == "n" ? 10 : 62;

    for (var i = 0; i < len; i++) {
        var r = Math.floor(Math.random() * (max - min) + min);
        s += String.fromCharCode(r += r > 9 ? r < 36 ? 55 : 61 : 48);
    }
    return s;
};

const getRandomInt = (v) => {
    return Math.floor(Math.random() * v);
};

const getRandomAmount = (min = 100000, max = 50000000, step = 10000) => {
    const steps = Math.floor((max - min) / step);
    return Math.floor(Math.random() * steps) * step + min;
};

const getRandom = (arr) => {
    return arr[Math.floor(Math.random() * arr.length)];
};

const getRandomEmail = (name = '', index = 0) => {
    const cleaned = String(name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9가-힣]+/g, '.')
        .replace(/^\.+|\.+$/g, '');

    const base = cleaned || `member${index + 1}`;
    const domains = ['example.com', 'nine-lab.io', 'mail.test'];
    return `${base}${index > 0 ? `.${index}` : ''}@${getRandom(domains)}`;
};

const getRandomNameKor = () => {
    const data1 = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황", "안", "송", "류", "전", "홍", "고", "문", "양", "손", "배", "조", "백", "허", "유", "남", "심", "노", "정", "하", "곽", "성", "차", "주", "우", "구", "신", "임", "나", "전", "민", "유", "진", "지", "엄", "채", "원", "천", "방", "공", "강", "현", "함", "변", "염", "양", "변", "여", "추", "노", "도", "소", "신", "석", "선", "설", "마", "길", "주", "연", "방", "위", "표", "명", "기", "반", "왕", "금", "옥", "육", "인", "맹", "제", "모", "장", "남", "탁", "국", "여", "진", "어", "은", "편", "구", "용"];
    const data2 = ["가", "강", "건", "경", "고", "관", "광", "구", "규", "근", "기", "길", "나", "남", "노", "누", "다", "단", "달", "담", "대", "덕", "도", "동", "두", "라", "래", "로", "루", "리", "마", "만", "명", "무", "문", "미", "민", "바", "박", "백", "범", "별", "병", "보", "빛", "사", "산", "상", "새", "서", "석", "선", "설", "섭", "성", "세", "소", "솔", "수", "숙", "순", "숭", "슬", "승", "시", "신", "아", "안", "애", "엄", "여", "연", "영", "예", "오", "옥", "완", "요", "용", "우", "원", "월", "위", "유", "윤", "율", "으", "은", "의", "이", "익", "인", "일", "잎", "자", "잔", "장", "재", "전", "정", "제", "조", "종", "주", "준", "중", "지", "진", "찬", "창", "채", "천", "철", "초", "춘", "충", "치", "탐", "태", "택", "판", "하", "한", "해", "혁", "현", "형", "혜", "호", "홍", "화", "환", "회", "효", "훈", "휘", "희", "운", "모", "배", "부", "림", "봉", "혼", "황", "량", "린", "을", "비", "솜", "공", "면", "탁", "온", "디", "항", "후", "려", "균", "묵", "송", "욱", "휴", "언", "령", "섬", "들", "견", "추", "걸", "삼", "열", "웅", "분", "변", "양", "출", "타", "흥", "겸", "곤", "번", "식", "란", "더", "손", "술", "훔", "반", "빈", "실", "직", "흠", "흔", "악", "람", "뜸", "권", "복", "심", "헌", "엽", "학", "개", "롱", "평", "늘", "늬", "랑", "얀", "향", "울", "련"];
    return getRandom(data1) + getRandom(data2) + getRandom(data2);
};
const getRandomName = () => {
    const firstNames = [
        "James", "John", "Robert", "Michael", "William", "David", "Richard", "Joseph", "Thomas", "Charles",
        "Mary", "Patricia", "Jennifer", "Linda", "Elizabeth", "Barbara", "Susan", "Jessica", "Sarah", "Karen",
        "Daniel", "Matthew", "Anthony", "Mark", "Donald", "Steven", "Paul", "Andrew", "Joshua", "Kenneth"
    ];
    const lastNames = [
        "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez",
        "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin",
        "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson"
    ];
    return `${getRandom(firstNames)} ${getRandom(lastNames)}`;
};

const getRandomTel = () => {
    return "010-****-" + (getRandomInt(9000) + 1000);
};

const getRandomHearColor = () => {
    return "#" + nine.lpad(getRandomInt(255).toString(16), 2) + nine.lpad(getRandomInt(255).toString(16), 2) + nine.lpad(getRandomInt(255).toString(16), 2);
};

const getRandomHearColor3 = () => {
    const arr = exampleData.generateCommonCode("COLOR3");
    //trace.log(exampleData.generateCommonCode("COLOR3"));
    const index = getRandomInt(arr.length);
    return arr[index].code;
};

const getRandomRemark = () => {
    let v = "";
    for (var i = 0; i < getRandomInt(5); i++) {
        for (var j = 0; j < getRandomInt(5) + 2; j++) {
            v += getRandomString(getRandomInt(5) + 5) + " ";
        }
        v += "\n";
    }
    return v.trim();
};

const getCommonCodeValues = (group, { includeEmpty = false, fallbackGroup = null } = {}) => {
    let list = exampleData.generateCommonCode(group);
    if ((!list || list.length === 0) && fallbackGroup) {
        list = exampleData.generateCommonCode(fallbackGroup);
    }
    const codes = (list || []).map((item) => item.code);
    return includeEmpty ? ["", ...codes] : codes;
};

const exampleData = {

    generateCommonCode(group) {
        const masterCommonCodes = [
            { group: 'COMPANY', code: 'NINE', codename: 'Ninebone' },
            { group: 'COMPANY', code: 'LAB', codename: 'Nine Lab' },
            { group: 'COMPANY', code: 'CORE', codename: 'Nine Core' },

            { group: 'DEPART', code: 'A', codename: 'Planning' },
            { group: 'DEPART', code: 'B', codename: 'Development' },
            { group: 'DEPART', code: 'C', codename: 'Design' },
            { group: 'DEPART', code: 'D', codename: 'Marketing' },
            { group: 'DEPART', code: 'E', codename: 'Sales' },
            { group: 'DEPART', code: 'F', codename: 'HR' },

            { group: 'DEPART1', code: 'A1', codename: 'Strategy' },
            { group: 'DEPART1', code: 'A2', codename: 'Product Ops' },
            { group: 'DEPART1', code: 'B1', codename: 'Frontend' },
            { group: 'DEPART1', code: 'B2', codename: 'Backend' },
            { group: 'DEPART1', code: 'C1', codename: 'UX/UI' },
            { group: 'DEPART1', code: 'C2', codename: 'Brand System' },
            { group: 'DEPART1', code: 'D1', codename: 'Growth' },
            { group: 'DEPART1', code: 'D2', codename: 'Content' },
            { group: 'DEPART1', code: 'E1', codename: 'Enterprise' },
            { group: 'DEPART1', code: 'E2', codename: 'Partner' },
            { group: 'DEPART1', code: 'F1', codename: 'Recruiting' },
            { group: 'DEPART1', code: 'F2', codename: 'People Ops' },

            { group: 'SHIFT', code: 'D', codename: 'Day' },
            { group: 'SHIFT', code: 'E', codename: 'Evening' },
            { group: 'SHIFT', code: 'N', codename: 'Night' },
            { group: 'SHIFT', code: 'O', codename: 'Off' },
            { group: 'SHIFT', code: 'V', codename: 'Vacation' },
            { group: 'SHIFT', code: 'S', codename: 'Standby' },

            { group: 'SEX', code: 'M', codename: 'Male' },
            { group: 'SEX', code: 'F', codename: 'Female' },
            { group: 'COLOR', code: '#ffffff', codename: 'white' },
            { group: 'COLOR', code: '#ff0000', codename: 'red' },
            { group: 'COLOR', code: '#00ff00', codename: 'green' },
            { group: 'COLOR', code: '#0000ff', codename: 'blud' },
            { group: 'COLOR2', code: '#00ffff', codename: 'a' },
            { group: 'COLOR2', code: '#ffff00', codename: 'b' },
            { group: 'COLOR2', code: '#ff00ff', codename: 'c' },
            { group: 'COLOR3', code: '#0000ff', codename: 'blue' },
            { group: 'COLOR3', code: '#000000', codename: 'black' },
            { group: 'COLOR3', code: '#808080', codename: 'gray' },
            { group: 'COLOR3', code: '#c0c0c0', codename: 'silver' },
            { group: 'COLOR3', code: '#ffff00', codename: 'yellow' },
            { group: 'COLOR3', code: '#ffa500', codename: 'orange' },
            { group: 'COLOR3', code: '#800080', codename: 'purple' },
            { group: 'COLOR3', code: '#ffc0cb', codename: 'pink' },
            { group: 'COLOR3', code: '#a52a2a', codename: 'brown' },
            { group: 'COLOR3', code: '#00ffff', codename: 'cyan' },
            { group: 'COLOR3', code: '#800000', codename: 'maroon' },
            { group: 'COLOR3', code: '#008000', codename: 'darkgreen' },
            { group: 'COLOR3', code: '#000080', codename: 'navy' },
            { group: 'COLOR3', code: '#808000', codename: 'olive' },
            { group: 'COLOR3', code: '#ffd700', codename: 'gold' },
            { group: 'COLOR3', code: '#4b0082', codename: 'indigo' },
            { group: 'COLOR3', code: '#ee82ee', codename: 'violet' },
            { group: 'COLOR3', code: '#40e0d0', codename: 'turquoise' },
            { group: 'COLOR3', code: '#faebd7', codename: 'antiquewhite' },
            { group: 'COLOR3', code: '#f5f5dc', codename: 'beige' },
        ];

        return masterCommonCodes.filter(item => item.group === group);
    },
    getCommonCode(group, code) {
        const arr = exampleData.generateCommonCode(group);
        const o = arr.filter(item => item.code === code);

        return o[0].codename;
    },
    getMessage(lang, code) {
        const messages = [
            { lang: 'en', code: 'Renderer', codename: 'Renderer' },
            { lang: 'ko', code: 'Renderer', codename: '한국어 렌더러' },
            { lang: 'en', code: 'Radio Button', codename: 'Radio Button' },
            { lang: 'ko', code: 'Radio Button', codename: '라디오 버튼' },
        ];

        const found = messages.find(item => item.lang === lang && item.code === code);
        return found ? found.codename : code;
    },
    _jsonCache: new Map(),
	async loadJsonData(jsonPath, { cache = true, normalizePic = true, limit = null } = {}) {
		try {
			const url = /^https?:\/\//.test(jsonPath) ? jsonPath : getAssetUrl(jsonPath);
			const maxRows = typeof limit === 'number' && limit > 0 ? limit : null;
			const cacheKey = maxRows ? `${url}#limit=${maxRows}` : url;

			if (cache && this._jsonCache.has(cacheKey)) {
				return this._jsonCache.get(cacheKey);
			}

			const res = await fetch(url);
			if (!res.ok) {
				throw new Error(`JSON 로드 실패 (${res.status}): ${url}`);
			}

			const payload = await res.json();
			let rows = payload;

			if (payload && !Array.isArray(payload) && Array.isArray(payload.files)) {
				const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
				const chunkSize = Number(payload.chunkSize) || 0;
				const targetFiles =
					maxRows && chunkSize > 0
						? payload.files.slice(0, Math.ceil(maxRows / chunkSize))
						: payload.files;

				const chunks = await Promise.all(
					targetFiles.map(async (fileName) => {
						const partUrl = /^https?:\/\//.test(fileName)
							? fileName
							: `${baseDir}${fileName.replace(/^\/+/, '')}`;
						const partRes = await fetch(partUrl);
						if (!partRes.ok) {
							throw new Error(`청크 로드 실패 (${partRes.status}): ${partUrl}`);
						}
						return partRes.json();
					}),
				);
				rows = chunks.flat();
			}

			if (Array.isArray(rows) && maxRows && rows.length > maxRows) {
				rows = rows.slice(0, maxRows);
			}

			if (normalizePic && Array.isArray(rows)) {
				for (let i = 0; i < rows.length; i++) {
					const row = rows[i];
					if (row && typeof row.PIC === 'string' && row.PIC && !/^https?:\/\//.test(row.PIC)) {
						row.PIC = getAssetUrl(row.PIC);
					}
				}
			}

			if (cache) {
				this._jsonCache.set(cacheKey, rows);
			}

			return rows;
		} catch (e) {
			console.error(e);
			throw e;
		}
	},
    generateRandomData(cnt) {
        const data = [];
        const amtRanges = [
            [100000, 100000000, 10000],
            [500000, 50000000, 10000],
            [1000000, 300000000, 50000],
        ];

        const companyCodes = getCommonCodeValues("COMPANY");
        const departCodes = getCommonCodeValues("DEPART", { includeEmpty: false });
        const depart1Codes = getCommonCodeValues("DEPART1", { includeEmpty: false });
        const depart2Codes = getCommonCodeValues("DEPART2", { includeEmpty: false, fallbackGroup: "DEPART1" });

        // suppress 테스트용: 일정 행 수마다 같은 값 유지
        let currentCompany = getRandom(companyCodes);
        let currentDepart = getRandom(departCodes);
        let currentDepart1 = getRandom(depart1Codes);
        let currentDepart2 = getRandom(depart2Codes);

        for (let i = 0; i < cnt; i++) {
            if (i > 0 && i % 10 === 0) {
                currentCompany = getRandom(companyCodes);
            }
            if (i > 0 && i % 5 === 0) {
                currentDepart = getRandom(departCodes);
            }
            if (i > 0 && i % 3 === 0) {
                currentDepart1 = getRandom(depart1Codes);
            }
            if (i > 0 && i % 2 === 0) {
                currentDepart2 = getRandom(depart2Codes);
            }

            const name = [4, 13, 100].includes(i) ? 'nandoo' : getRandomName();
            const row = {
                ORDER: i + 1,
                NAME: name,
                PIC: getAssetUrl(`images/pic/pic_${getRandomInt(20)}.jpg`),
                SEX: getRandom(["M", "F"]),
                AGE: 20 + getRandomInt(80),
                TEL: getRandomTel(),
                EMAIL: getRandomEmail(name, i),
                COLOR1: getRandomHearColor(),
                COLOR2: getRandomHearColor(),
                COLOR3: getRandomHearColor3(),
                STATUS: getRandom(["", "C", "W"]),
                COMPANY: currentCompany,
                DEPART: currentDepart,
                DEPART1: currentDepart1,
                DEPART2: currentDepart2,
                BIRTH_YMD: `${getRandomInt(60) + 1950}-${nine.lpad(getRandomInt(12) + 1, 2)}-${nine.lpad(getRandomInt(28) + 1, 2)}`,
                BIRTH_DT: `${getRandomInt(60) + 1950}-${nine.lpad(getRandomInt(12) + 1, 2)}-${nine.lpad(getRandomInt(28) + 1, 2)}T${nine.lpad(getRandomInt(23) + 1, 2)}:${nine.lpad(getRandomInt(59) + 1, 2)}`,
                M: `${getRandomInt(60) + 1950}-${nine.lpad(getRandomInt(12) + 1, 2)}`,
                W: `${getRandomInt(60) + 1950}-W${nine.lpad(getRandomInt(52) + 1, 2)}`,
                T: `${nine.lpad(getRandomInt(23) + 1, 2)}:${nine.lpad(getRandomInt(59) + 1, 2)}`,
                RMK: "",
                RMK1: getRandomRemark(),
                RMK2: getRandomRemark(),
            };

            for (let m = 1; m <= 12; m++) {
                const [min, max, step] = amtRanges[(m - 1) % amtRanges.length];
                row[`REC${m}`] = getRandomInt(101);
                row[`AMT${m}`] = getRandomAmount(min, max, step);
                row[`O_AMT${m}`] = getRandomAmount(min, max, step);
                row[`N_AMT${m}`] = getRandomAmount(min, max, step);
            }

            for (let k = 1; k <= 3; k++) {
                row[`MON${k}`] = Array.from({ length: 12 }, () => getRandomInt(101)).join(",");
            }

            data.push(row);
        }

        return data;
    },
    generateRandomData2(cnt) { /** Monthly Summary */
        const data = [];
        const arrShift = ["D", "E", "N", "O", "V", "S"];

        for (let i = 0; i < cnt; i++) {
            const name = [4, 13, 100].includes(i) ? 'nandoo' : getRandomName();
            const days = {};
            const dayValues = [];

            for (let d = 1; d <= 31; d++) {
                const val = getRandom(arrShift);
                days[`D${d}`] = val;
                dayValues.push(val);
            }

            data.push({
                ORDER: i + 1,
                NAME: name,
                PIC: getAssetUrl(`images/pic/pic_${getRandomInt(20)}.jpg`),
                SEX: getRandom(["M", "F"]),
                AGE: 20 + getRandomInt(80),
                TEL: getRandomTel(),
                EMAIL: getRandomEmail(name, i),
                STATUS: getRandom(["", "C", "W"]),
                DEPART: getRandom(["", "A", "B", "C", "D", "E", "F", "G"]),
                //SHIFT: getRandom(["D", "E", "N", "O", "V", "S"]),
                ...days,
                D_CSV: dayValues.join(","),
            });
        }

        return data;
    },
    generateRandomTree(totalCount, { minChildren = 1, maxChildren = 10, maxDepth = 5 } = {}) {
        if (totalCount <= 0) return [];

        const data = [];
        let idCounter = 1;
        const amtRanges = [
            [100000, 100000000, 10000],
            [500000, 50000000, 10000],
            [1000000, 300000000, 50000],
        ];

        const createNode = (parentId1, depth, ageBase, ageRange) => {
            const nodeId1 = `node_${idCounter++}`;
            const name = getRandomName();
            const node = {
                id1: nodeId1,
                nodeId1,
                parentId1,
                depth,
                NAME: name,
                PIC: getAssetUrl(`images/pic/pic_${getRandomInt(20)}.jpg`),
                EMAIL: getRandomEmail(name, 0),
                STATUS: getRandom(["", "C", "W"]),
            };

            for (let m = 1; m <= 12; m++) {
                const [min, max, step] = amtRanges[(m - 1) % amtRanges.length];
                node[`AMT${m}`] = getRandomAmount(min, max, step);
            }

            return node;
        };

        // 1. 루트 노드 생성 (전체 데이터의 약 5~10%, 최소 1개)
        const rootCount = Math.max(1, Math.min(totalCount, Math.floor(totalCount * 0.02)));
        //const rootCount = Math.max(1, Math.min(totalCount, 20));
        const queue = [];

        for (let i = 0; i < rootCount; i++) {
            const root = createNode(null, 0, 30, 30);
            data.push(root);
            queue.push(root);
        }

        // 2. BFS 방식으로 큐에서 부모를 꺼내 최소 minChildren 이상 자식을 먼저 배분
        let head = 0;
        while (data.length < totalCount && head < queue.length) {
            const parent = queue[head++];

            // 최대 깊이에 도달했으면 자식을 만들지 않고 건너뜀
            if (parent.depth >= maxDepth) continue;

            const remaining = totalCount - data.length;
            const desiredChildren = minChildren + getRandomInt(maxChildren - minChildren + 1);
            const childCount = Math.min(remaining, desiredChildren);

            for (let i = 0; i < childCount; i++) {
                const child = createNode(parent.nodeId1, parent.depth + 1, 20, 35);
                data.push(child);

                if (child.depth < maxDepth) {
                    queue.push(child);
                }
            }
        }

        // 3. 큐가 소진되었는데도 totalCount가 남았다면(maxDepth 제한 등) 기존 노드에 고르게 추가
        let idx = 0;
        while (data.length < totalCount && data.length > 0) {
            const parent = data[idx % data.length];
            const child = createNode(parent.nodeId1, (parent.depth ?? 0) + 1, 20, 35);
            data.push(child);
            idx++;
        }

        return data;
    }
};

// _data/messages.js
const messageStore = {
    en: {
        'Renderer': 'Renderer',
        'Radio Button': 'Radio Button'
    },
    ko: {
        'Renderer': '한국어 렌더러',
        'Radio Button': '라디오 버튼'
    }
};

// 실제 DB 조회처럼 비동기(Promise)로 시뮬레이션
async function fetchMessages(lang) {
    // 네트워크 지연 흉내 (원하면 제거 가능)
    await new Promise(resolve => setTimeout(resolve, 10));
    return messageStore[lang] || messageStore['en'];
}


export { exampleData, fetchMessages };
