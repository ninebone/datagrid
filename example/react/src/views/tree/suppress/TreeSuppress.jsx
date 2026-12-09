import { useEffect, useRef } from 'react';
import { NINE_TABLE } from "@ninebone/datagrid";
import { exampleData } from '@/_data/example-data.js';
import { exampleProvider } from "@/_data/example-provider.js";

const Button = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = async (params = {}) => {
		//const rows = await exampleData.loadJsonData('/data/json/example-data.json', { limit: DATA_CNT });
		const rows = await exampleData.generateRandomData(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	useEffect(() => {
		tableRef.current.addEventListener(NINE_TABLE.EVENT.LOAD, (e) => {
			tableRef.current.fields.add(["PIC", "EMAIL", "STATUS", "DEPART"]);
		}, { once: true });

		tableRef.current.provider.add({
			...exampleProvider,
			getCommonCode: (group, code) => exampleData.getCommonCode(group, code),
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
						<col width="50" fixed="left"/>
						<col width="100" fixed="left"/>
						<col width="100" fixed="left"/>
						<col width="180" fixed="left"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
						<col width="100"/>
					</colgroup>
					<thead>
					<tr>
						<th>Company</th>
						<th>Dept. #1</th>
						<th>Dept. #2</th>
						<th>Profile</th>
						<th>#1</th>
						<th>#2</th>
						<th>#3</th>
						<th>#4</th>
						<th>#5</th>
						<th>#6</th>
						<th>#7</th>
						<th>#8</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="COMPANY" suppress="1" text-align="center"></td>
						<td data-bind="DEPART" suppress="2" data-expr="provider.getCommonCode('DEPART', data.DEPART)"
							text-align="center"></td>
						<td data-bind="DEPART1" suppress="3" data-expr="provider.getCommonCode('DEPART1', data.DEPART1)"
							text-align="center"></td>
						<td data-bind="NAME" data-expr="provider.renderProfileCard(data)" html="true"></td>
						<td data-bind="AMT1" data-expr="Number(data.AMT1).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT2" data-expr="Number(data.AMT2).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT3" data-expr="Number(data.AMT3).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT4" data-expr="Number(data.AMT4).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT5" data-expr="Number(data.AMT5).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT6" data-expr="Number(data.AMT6).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT7" data-expr="Number(data.AMT7).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT8" data-expr="Number(data.AMT8).toLocaleString()" text-align="right"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

export default Button;