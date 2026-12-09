import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import "@ninebone/datagrid";

const CheckBox = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = async (params = {}) => {
		//const rows = await exampleData.loadJsonData('/data/json/example-data.json', { limit: DATA_CNT });
		const rows = await exampleData.generateRandomData(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	useEffect(() => {
		selectList();
	}, []);

	return (
		<>
			<h1>NineTable High-Performance Editable Grid & Cell Validation Showcase</h1>

			<nine-table ref={tableRef} show-footer="true" theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined} style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true">
					<colgroup>
						<col width="80"/>
						<col width="60"/>
						<col width="60"/>
						<col width="60"/>
						<col width="60"/>
						<col width="60"/>
						<col width="60"/>
						<col width="60"/>
						<col width="100"/>
						<col width="100"/>
						<col width="60"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2">NAME</th>
						<th colSpan="4">select</th>
						<th colSpan="3">text-align</th>
						<th colSpan="2">value & text</th>
						<th rowSpan="2">is-radio</th>
					</tr>
					<tr>
						<th>normal</th>
						<th cell-type="checkbox">All</th>
						<th cell-type="checkbox">enable</th>
						<th cell-type="checkbox">visible</th>
						<th>left</th>
						<th>center</th>
						<th>right</th>
						<th>true/false-value</th>
						<th>true/false-text</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME"></td>
						<td cell-type="checkbox" data-bind="SEX" ></td>
						<td cell-type="checkbox" data-bind="sel2" update-row-state="false"></td>
						<td cell-type="checkbox" data-bind="sel3" enable="data.REC1 > 70 ? true : false;"></td>
						<td cell-type="checkbox" data-bind="sel4" visible="data.REC1 > 70 ? true : false;"></td>
						<td cell-type="checkbox" data-bind="CHK1" text-align="left"></td>
						<td cell-type="checkbox" data-bind="CHK1" text-align="center"></td>
						<td cell-type="checkbox" data-bind="CHK1" text-align="right"></td>
						<td cell-type="checkbox" data-bind="CHK1" true-value="M" false-value="F"></td>
						<td cell-type="checkbox" data-bind="CHK1" text-align="right" true-value="M" false-value="F" true-text="Male" false-text="Female"></td>
						<td cell-type="checkbox" data-bind="CHK1" is-radio="true"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

export default CheckBox;