import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import "@ninebone/datagrid";

const Button = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = async (params = {}) => {
		//const rows = await exampleData.loadJsonData('/data/json/example-data.json', { limit: DATA_CNT });
		const rows = await exampleData.generateRandomData(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	useEffect(() => {
		tableRef.current.provider.add({
			checkNum: (n1,n2,n3) => {
				return Number(n1) + Number(n2) + Number(n3) > 100 ? true : false;
			},
		});

		selectList();
	}, []);

	return (
		<>
			<h1>NineTable High-Performance Editable Grid & Cell Validation Showcase</h1>

			<nine-table ref={tableRef} show-footer="true" theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined} style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true">
					<colgroup>
						<col width="80"/>
						<col width="50"/>
						<col width="50"/>
						<col width="50"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
						<col width="80"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2">NAME</th>
						<th colSpan="3">SAMPLE DATA</th>
						<th colSpan="3">constraints & text-align</th>
						<th colSpan="3">validate</th>
						<th rowSpan="2">enable</th>
						<th rowSpan="2">visible</th>
					</tr>
					<tr>
						<th>REC1</th>
						<th>REC2</th>
						<th>REC3</th>
						<th>min=10</th>
						<th>max=90</th>
						<th>scale=2</th>
						<th>case #1</th>
						<th>case #2</th>
						<th>case #3</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME"></td>
						<td data-bind="REC1" cell-type="input-number"></td>
						<td data-bind="REC2" cell-type="input-number"></td>
						<td data-bind="REC3" cell-type="input-number"></td>
						<td cell-type="button" data-bind="DEPART" data-expr="data.REC1 + ':' + data.NAME"></td>
						<td data-bind="REC2" cell-type="input-number" text-align="center" max="90"></td>
						<td data-bind="REC3" cell-type="input-number" text-align="right" scale="2"></td>
						<td data-bind="REC1" cell-type="input-number" validator="data.REC1 < 50 ? true : false"></td>
						<td data-bind="REC2" cell-type="input-number" validator="data.REC2 < 50 ? true : false"></td>
						<td data-bind="REC3" cell-type="input-number"
							validator="provider.checkNum(data.REC1,data.REC2,data.REC3)"></td>
						<td data-bind="REC1" cell-type="input-number" enable="data.REC1 < 50 ? true : false"></td>
						<td data-bind="REC2" cell-type="input-number" visible="data.REC2 < 50"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

export default Button;