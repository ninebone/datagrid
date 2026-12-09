import { useEffect, useRef } from 'react';
import { exampleData } from '@/_data/example-data.js';
import { exampleProvider } from "@/_data/example-provider.js";
import { NINE_TABLE } from "@ninebone/datagrid";

const Overview = () => {
	const DATA_CNT = 10_000;
	const tableRef = useRef(null);

	const selectList = (params = {}) => {
		const rows = exampleData.generateRandomTree(DATA_CNT);
		tableRef.current.data.set(rows);
	};

	useEffect(() => {

		tableRef.current.addEventListener(NINE_TABLE.EVENT.LOAD, (e) => {
			tableRef.current.fields.add(["PIC", "EMAIL", "STATUS", "DEPART"]);
		}, { once: true });

		tableRef.current?.provider.add({
			...exampleProvider,
		});

		selectList();
	}, []);

	return (
		<>
			<h1>NineTable Tree Overview</h1>

			<nine-table ref={tableRef} show-footer="true" theme={localStorage.getItem('nine_table_theme_dark') === 'true' ? 'dark' : undefined} style={{width: '90%', height: '80vh'}}>
				<table row-indicator="true">
					<colgroup>
						<col width="250" background="red" fixed="left"/>
						<col width="100"/>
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
					<tr style={{height: '32px'}}>
						<th rowSpan="2" cell-type="tree" filtering="true">TREE NAME</th>
						<th>nodeId</th>
						<th colSpan="8" data-expr="...">Renderer</th>
					</tr>
					<tr style={{height: '32px'}}>
						<th>parentId</th>
						<th>1</th>
						<th filtering="true">2</th>
						<th>3</th>
						<th>4</th>
						<th>5</th>
						<th>6</th>
						<th>7</th>
						<th>8</th>
					</tr>
					</thead>
					<tbody>
					<tr>
						<td data-bind="NAME" data-expr="provider.renderProfileCard(data)" rowSpan="2" cell-type="tree"
							key-name="nodeId1" parent-key-name="parentId1" html="true"></td>

						<td data-bind="nodeId1"></td>

						<td data-bind="AMT1" data-expr="Number(data.AMT1).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT2" data-expr="Number(data.AMT2).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT3" data-expr="Number(data.AMT3).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT4" data-expr="Number(data.AMT4).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT5" data-expr="Number(data.AMT5).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT6" data-expr="Number(data.AMT6).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT7" data-expr="Number(data.AMT7).toLocaleString()" text-align="right"></td>
						<td data-bind="AMT8" data-expr="Number(data.AMT8).toLocaleString()" text-align="right"></td>
					</tr>
					<tr>
						<td data-bind="parentId1"></td>
						<td data-bind="AMT1" data-expr="provider.renderAmountBar(data.AMT1, '#ccc')" html="true"></td>
						<td data-bind="AMT2" data-expr="provider.renderAmountBar(data.AMT2, '#ccc')" html="true"></td>
						<td data-bind="AMT3" data-expr="provider.renderAmountBar(data.AMT3, '#ccc')" html="true"></td>
						<td data-bind="AMT4" data-expr="provider.renderAmountBar(data.AMT4, '#ccc')" html="true"></td>
						<td data-bind="AMT5" data-expr="provider.renderAmountBar(data.AMT5, '#ccc')" html="true"></td>
						<td data-bind="AMT6" data-expr="provider.renderAmountBar(data.AMT6, '#ccc')" html="true"></td>
						<td data-bind="AMT7" data-expr="provider.renderAmountBar(data.AMT7, '#ccc')" html="true"></td>
						<td data-bind="AMT8" data-expr="provider.renderAmountBar(data.AMT8, '#ccc')" html="true"></td>
					</tr>
					</tbody>
				</table>
			</nine-table>
		</>
	);
};

const buttonStyle = {
	padding: '6px 14px',
	color: 'white',
	cursor: 'pointer',
	borderRadius: '4px',
	border: '1px solid #d9d9d9',
	background: 'green',
	fontWeight: '500',
	fontSize: '13px'
};

export default Overview;