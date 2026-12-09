import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import "@ninebone/datagrid";

const Renderer = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = async (params = {}) => {
		//const rows = await exampleData.loadJsonData('/data/json/example-data.json', { limit: DATA_CNT });
		const rows = await exampleData.generateRandomData(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	useEffect(() => {
		tableRef.current.provider.add?.({
			renderBadge: (val) => {
				if (val > 50) {
					return `<span style="display: block; box-sizing: border-box; padding: 0 6px; background: #d1e7dd; color: #0f5132; border-radius: 4px;">High</span>`;
				} else {
					return `<span style="display: block; box-sizing: border-box; padding: 0 6px; background: #f8d7da; color: #842029; border-radius: 4px;">Low</span>`;
				}
			},
			formatDecimalNumber: (num, decimals = 2) => {
				if (isNaN(num)) return 0;
				const factor = Math.pow(10, decimals);
				return Math.round(num * factor) / factor;
			},
			sum: (data, colnm) => {
				const fields = tableRef.current.fields.get();
				const idx = fields.indexOf(colnm);
				const values = data.map(r => r.v ? r.v[idx] : 0);
				return values.reduce((acc, cur) => acc + (Number(cur) || 0), 0);
			},
			avg: (data, colnm) => {
				const values = data.extract(colnm);
				const sumVal = values.reduce((acc, cur) => acc + (Number(cur) || 0), 0);
				return Math.round(sumVal / data.length * 100) / 100;
			},
			totalAvg: (colnm) => {
				const data = tableRef.current.sheet().view.getArray();
				const values = data.extract(colnm);
				const sumVal = values.reduce((acc, cur) => acc + (Number(cur) || 0), 0);
				return Math.round(sumVal / data.length * 100) / 100;
			},
			max: (data, colnm) => {
				const fields = tableRef.current.fields.get();
				const idx = fields.indexOf(colnm);
				if (idx < 0 || !Array.isArray(data) || data.length === 0) return 0;
				const values = data.map(r => r.v ? r.v[idx] : Number(r[prop]) || 0);
				return Math.max(...values.map(Number));
			},
			min: (data, colnm) => {
				const fields = tableRef.current.fields.get();
				const idx = fields.indexOf(colnm);
				if (idx < 0 || !Array.isArray(data) || data.length === 0) return 0;
				const values = data.map(r => r.v ? r.v[idx] : 0);
				return Math.min(...values.map(Number));
			},
		});

		selectList();
	}, []);

	return (
		<>
			<h1>NineTable Cell Renderer & Expression Example</h1>

			<nine-table ref={tableRef} show-footer="true" theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined} style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true">
					<colgroup>
						<col width="200"/>
						<col width="50"/>
						<col width="50"/>
						<col width="50"/>
						<col width="50"/>
						<col width="150"/>
						<col width="150"/>
						<col width="120"/>
						<col width="120"/>
						<col width="120"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2" cell-type="tree" filtering="true">NAME</th>
						<th rowSpan="2" filtering="true">AGE</th>
						<th colSpan="3">text-align</th>
						<th colSpan="5">data-expr</th>
						<th colSpan="2">color</th>
						<th rowSpan="2">visible</th>
					</tr>
					<tr>
						<th>left</th>
						<th>center</th>
						<th>right</th>
						<th>case #1 (combine)</th>
						<th>case #2 (html)</th>
						<th>case #3 (calculate)</th>
						<th>case #4 (with host)</th>
						<th>case #5 (html + host)</th>
						<th>color</th>
						<th>background</th>
					</tr>
					</thead>
					<tbody>
					<tr group-by="NAME" style={{height: '40px'}}>
						<td data-bind="NAME" cell-type="tree" colSpan="2"></td>
						<td data-bind="REC1" text-align="right" data-expr="provider.avg(childrenItems, 'REC1')"></td>
						<td data-bind="REC2" text-align="right" data-expr="provider.avg(childrenItems, 'REC2')"></td>
						<td data-bind="REC3" text-align="right" data-expr="provider.avg(childrenItems, 'REC3')"></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
					</tr>
					<tr group-by="AGE" style={{height: '40px'}}>
						<td data-bind="AGE" cell-type="tree" colSpan="2"></td>
						<td data-bind="REC1" text-align="right" data-expr="provider.avg(childrenItems, 'REC1')"></td>
						<td data-bind="REC2" text-align="right" data-expr="provider.avg(childrenItems, 'REC2')"></td>
						<td data-bind="REC3" text-align="right" data-expr="provider.avg(childrenItems, 'REC3')"></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
					</tr>
					<tr style={{height: '40px'}}>
						<td data-bind="REC1" cell-type="tree" colSpan="2"></td>
						<td data-bind="REC1" text-align="right"></td>
						<td data-bind="REC2" text-align="right"></td>
						<td data-bind="REC3" text-align="right"></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
					</tr>
					<tr style={{height: '40px'}}>
						<td data-bind="NAME" cell-type="tree"></td>
						<td data-bind="AGE"></td>
						<td data-bind="REC1" text-align="right"></td>
						<td data-bind="REC2" cell-type="input" text-align="right"></td>
						<td data-bind="REC3" text-align="right"></td>
						<td data-expr="data.NAME + ' (' + data.AGE + ')'"></td>
						<td data-expr="'[<b><font color=blue>' + data.AGE + '</font></b>] ' + data.NAME"
							html="true"></td>
						<td data-expr="Math.round((Number(data.REC1) + Number(data.REC2) + Number(data.REC3)) / 3)"></td>
						<td data-expr="provider.formatDecimalNumber((data.REC1 + data.REC2 + data.REC3) / 3, 2)"></td>
						<td data-expr="provider.renderBadge(data.REC1)" html="true"></td>
						<td data-bind="REC1" color="data.REC1 < 50 ? 'red' : ''"></td>
						<td data-bind="REC1" background-color="data.REC1 < 50 ? 'rgba(255,0,0,0.5)' : ''"></td>
						<td data-bind="REC1" visible="data.REC1 < 50 ? true : false"></td>
					</tr>
					</tbody>
				</table>
				<table row-indicator="true">
					<colgroup>
						<col width="200"/>
						<col width="50"/>
						<col width="50"/>
						<col width="50"/>
						<col width="50"/>
						<col width="150"/>
						<col width="150"/>
						<col width="120"/>
						<col width="120"/>
						<col width="120"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2" cell-type="tree" filtering="true">NAME</th>
						<th rowSpan="2" filtering="true">AGE</th>
						<th colSpan="3">text-align</th>
						<th colSpan="5">data-expr</th>
						<th colSpan="2">color</th>
						<th rowSpan="2">visible</th>
					</tr>
					<tr>
						<th>left</th>
						<th>center</th>
						<th>right</th>
						<th>case #1 (combine)</th>
						<th>case #2 (html)</th>
						<th>case #3 (calculate)</th>
						<th>case #4 (with host)</th>
						<th>case #5 (html + host)</th>
						<th>color</th>
						<th>background</th>
					</tr>
					</thead>
					<tbody>
					<tr group-by="NAME">
						<td data-bind="NAME" cell-type="tree" colSpan="2"></td>
						<td data-bind="REC1" text-align="right" data-expr="provider.avg(childrenItems, 'REC1')"></td>
						<td data-bind="REC2" text-align="right" data-expr="provider.avg(childrenItems, 'REC2')"></td>
						<td data-bind="REC3" text-align="right" data-expr="provider.avg(childrenItems, 'REC3')"></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
					</tr>
					<tr style={{height: '40px'}}>
						<td data-bind="NAME" cell-type="tree"></td>
						<td data-bind="AGE"></td>
						<td data-bind="REC1" text-align="right"></td>
						<td data-bind="REC2" cell-type="input" text-align="right"></td>
						<td data-bind="REC3" text-align="right"></td>
						<td data-expr="data.NAME + ' (' + data.AGE + ')'"></td>
						<td data-expr="'[<b><font color=blue>' + data.AGE + '</font></b>] ' + data.NAME"
							html="true"></td>
						<td data-expr="Math.round((Number(data.REC1) + Number(data.REC2) + Number(data.REC3)) / 3)"></td>
						<td data-expr="provider.formatDecimalNumber((data.REC1 + data.REC2 + data.REC3) / 3, 2)"></td>
						<td data-expr="provider.renderBadge(data.REC1)" html="true"></td>
						<td data-bind="REC1" color="data.REC1 < 50 ? 'red' : ''"></td>
						<td data-bind="REC1" background-color="data.REC1 < 50 ? 'rgba(255,0,0,0.5)' : ''"></td>
						<td data-bind="REC1" visible="data.REC1 < 50 ? true : false"></td>
					</tr>
					<tr>
						<td data-bind="NAME" cell-type="tree"></td>
						<td data-bind="AGE"></td>
						<td data-bind="REC1" text-align="right"></td>
						<td data-bind="REC2" cell-type="input" text-align="right"></td>
						<td data-bind="REC3" text-align="right"></td>
						<td data-expr="data.NAME + ' (' + data.AGE + ')'"></td>
						<td data-expr="'[<b><font color=blue>' + data.AGE + '</font></b>] ' + data.NAME"
							html="true"></td>
						<td data-expr="Math.round((data.REC1 + data.REC2 + data.REC3) / 3)"></td>
						<td data-expr="provider.formatDecimalNumber((data.REC1 + data.REC2 + data.REC3) / 3, 2)"></td>
						<td data-expr="provider.renderBadge(data.REC1)" html="true"></td>
						<td data-bind="REC1" color="data.REC1 < 50 ? 'red' : ''"></td>
						<td data-bind="REC1" background-color="data.REC1 < 50 ? 'rgba(255,0,0,0.5)' : ''"></td>
						<td data-bind="REC1" visible="data.REC1 < 50 ? true : false"></td>
					</tr>
					</tbody>
					<tfoot>
					<tr>
						<td data-bind="NAME" cell-type="tree" colSpan="2"></td>
						<td data-bind="REC1" text-align="right" data-expr="provider.totalAvg('REC1')"></td>
						<td data-bind="REC2" text-align="right" data-expr="provider.totalAvg('REC2')"></td>
						<td data-bind="REC3" text-align="right" data-expr="provider.totalAvg('REC3')"></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
						<td></td>
					</tr>
					</tfoot>
				</table>
			</nine-table>
		</>
);
};

export default Renderer;