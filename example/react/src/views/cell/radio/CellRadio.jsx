import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import "@ninebone/datagrid";

const Radio = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = async (params = {}) => {
		//const rows = await exampleData.loadJsonData('/data/json/example-data.json', { limit: DATA_CNT });
		const rows = await exampleData.generateRandomData(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	const selectCode = async () => {
		setTimeout( () => {
			tableRef.current.getCommonCode = (group) => {
				return exampleData.generateCommonCode(group);
			};
		});
	};

	useEffect(() => {
		selectCode();
		selectList();
	}, []);

	return (
		<>
			<h1>NineTable High-Performance Editable Grid & Cell Validation Showcase</h1>

			<nine-table ref={tableRef} show-footer="true"
						theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined}
						style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true">
					<colgroup>
						<col width="80"/>
						<col width="50"/>
						<col width="130"/>
						<col width="50"/>
						<col width="170"/>
						<col width="50"/>
						<col width="450"/>
						<col width="50"/>
						<col width="190"/>
						<col width="130"/>
						<col width="130"/>
					</colgroup>
					<thead>
					<tr>
						<th rowSpan="2">NAME</th>
						<th colSpan="2">SEX</th>
						<th colSpan="2">STATUS</th>
						<th colSpan="2">DEPART (data-source)</th>
						<th colSpan="2">DEPART1 (datalist)</th>
						<th rowSpan="2">enable</th>
						<th rowSpan="2">visible</th>
					</tr>
					<tr>
						<th style={{filter: 'brightness(0.95)'}}>code</th>
						<th>radio</th>
						<th style={{filter: 'brightness(0.95)'}}>code</th>
						<th>radio</th>
						<th style={{filter: 'brightness(0.95)'}}>code</th>
						<th>radio</th>
						<th style={{filter: 'brightness(0.95)'}}>code</th>
						<th>radio</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME"></td>

						<td data-bind="SEX" text-align="center"
							style={{filter: 'brightness(0.98)'}}></td>
						<td cell-type="radio" data-bind="SEX" text-align="center"
							data-source="provider.getCommonCode('SEX')" key-name="code" value-name="codename"></td>

						<td data-bind="STATUS" text-align="center"
							style={{filter: 'brightness(0.98)'}}></td>
						<td cell-type="radio" data-bind="STATUS" text-align="center"
							data-source="provider.getCommonCode('STATUS')" key-name="code" value-name="codename"></td>

						<td data-bind="DEPART" text-align="center"
							style={{filter: 'brightness(0.98)'}}></td>
						<td cell-type="radio" data-bind="DEPART" text-align="center"
							data-source="provider.getCommonCode('DEPART')" key-name="code" value-name="codename"></td>


						<td data-bind="DEPART1" text-align="center"
							style={{filter: 'brightness(0.98)'}}></td>
						<td cell-type="radio" data-bind="DEPART1" text-align="center">
							<datalist>
								<option k="A" v="#AAA"/>
								<option k="B" v="#BBB"/>
								<option k="C" v="#CCC"/>
							</datalist>
						</td>

						<td cell-type="radio" data-bind="SEX" data-source="provider.getCommonCode('SEX')"
							key-name="code" value-name="codename"
							enable="data.STATUS === 'C' ? true : false"></td>

						<td cell-type="radio" data-bind="SEX" data-source="provider.getCommonCode('SEX')"
							key-name="code" value-name="codename"
							visible="data.STATUS === 'C' ? true : false"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

export default Radio;