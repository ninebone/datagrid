import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import "@ninebone/datagrid";

const InputDate = () => {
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

			<nine-table ref={tableRef} show-footer="true"
						theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined}
						style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true" edit-trigger="click" caption="Edit on Click">
					<colgroup>
						<col width="80"/>
						<col width="90"/>
						<col width="130"/>
						<col width="50"/>
						<col width="70"/>
						<col width="80"/>
						<col width="120"/>
						<col width="190"/>
						<col width="100"/>
						<col width="110"/>
						<col width="130"/>
						<col width="120"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2">NAME</th>
						<th colSpan="5">SAMPLE DATA</th>
						<th colSpan="5">input-date</th>
						<th rowSpan="2">*</th>
					</tr>
					<tr>
						<th>Date</th>
						<th>Datetime</th>
						<th>Time</th>
						<th>Month</th>
						<th>Week</th>
						<th>date</th>
						<th>datetime-local</th>
						<th>time</th>
						<th>month</th>
						<th>week</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME"></td>
						<td data-bind="BIRTH_YMD"></td>
						<td data-bind="BIRTH_DT"></td>
						<td data-bind="T"></td>
						<td data-bind="M"></td>
						<td data-bind="W"></td>
						<td data-bind="BIRTH_YMD" cell-type="input-date"></td>
						<td data-bind="BIRTH_DT" cell-type="input-date" date-type="datetime-local"></td>

						<td data-bind="T" cell-type="input-date" date-type="time" text-align="center"></td>
						<td data-bind="M" cell-type="input-date" date-type="month"></td>
						<td data-bind="W" cell-type="input-date" date-type="week"></td>
						<td data-bind="BIRTH_YMD" cell-type="input-date"></td>
					</tr>
					</tbody>
				</table>
				<table row-indicator="true" caption="Always Edit Mode">
					<colgroup>
						<col width="80"/>
						<col width="90"/>
						<col width="130"/>
						<col width="50"/>
						<col width="70"/>
						<col width="80"/>
						<col width="120"/>
						<col width="190"/>
						<col width="100"/>
						<col width="110"/>
						<col width="130"/>
						<col width="120"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2">NAME</th>
						<th colSpan="5">SAMPLE DATA</th>
						<th colSpan="5">input-date</th>
						<th rowSpan="2">*</th>
					</tr>
					<tr>
						<th>Date</th>
						<th>Datetime</th>
						<th>Time</th>
						<th>Month</th>
						<th>Week</th>
						<th>date</th>
						<th>datetime-local</th>
						<th>time</th>
						<th>month</th>
						<th>week</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME"></td>
						<td data-bind="BIRTH_YMD"></td>
						<td data-bind="BIRTH_DT"></td>
						<td data-bind="T"></td>
						<td data-bind="M"></td>
						<td data-bind="W"></td>
						<td data-bind="BIRTH_YMD" cell-type="input-date"></td>
						<td data-bind="BIRTH_DT" cell-type="input-date" date-type="datetime-local"></td>

						<td data-bind="T" cell-type="input-date" date-type="time"></td>
						<td data-bind="M" cell-type="input-date" date-type="month"></td>
						<td data-bind="W" cell-type="input-date" date-type="week"></td>
						<td data-bind="BIRTH_YMD" cell-type="input-date"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

export default InputDate;