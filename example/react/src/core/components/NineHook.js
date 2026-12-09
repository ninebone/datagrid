import React, { createContext, useEffect, useState, useContext, lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';


// ==========================================
// 1. 내부 기능 A: ScreenContext 및 구조
// ==========================================
const ScreenContext = createContext();
export const useScreen = () => useContext(ScreenContext);

const ScreenProvider = ({ children }) => {
	const [activeView, setActiveView] = useState('list-wrapper');
	const [selectedData, setSelectedData] = useState(null);

	const goto = (selector, data) => {
		setActiveView(selector);
		if (data) setSelectedData(data);
	};

	return React.createElement(
		ScreenContext.Provider,
		{ value: { activeView, selectedData, goto } },
		children
	);
};

// 💡 라이브러리 내장 디폴트 터미널 스타일 404 컴포넌트
const Default404 = () => {
	return React.createElement(
		'div',
		{ style: { padding: '25px', background: '#121314', color: '#666', fontFamily: 'Consolas, Monaco, monospace', fontSize: '14px', minHeight: '100%', flexGrow: 1 } },
		'[SYSTEM] 404 - COMMAND OR COMPONENT NOT FOUND'
	);
};

const createDynamicRoutes = (menuData, projectViews, Custom404) => {
	// 기본 404 및 홈 설정
	const lazyLoad = (viewPath) => {
		const importer = projectViews[viewPath];

		// 🎯 [404 해결 포인트] 사용자가 등록한 404가 있으면 그걸 쓰고, 없으면 기본 내장 404를 띄웁니다.
		if (!importer) {
			return Custom404 ? Custom404 : Default404;
		}
		return lazy(() => importer());
	};

	const dynamicRoutes = [
		{ path: "/", Component: lazyLoad("Home.jsx") },
		{ path: "/log", Component: lazyLoad("nine/log/NineLog.jsx") },
		//{ path: "/query/stat", Component: lazyLoad("nine/log/NineQueryStat.jsx") },
	];

	if (menuData && Array.isArray(menuData)) {
		menuData.forEach((menu) => {
			if (menu.path) {
				const cleanPath = menu.path.replace(/^\/+|\/+$/g, "");
				const pathParts = cleanPath.split("/");
				const len = pathParts.length;

				let combinedName = "";
				const startIdx = Math.max(0, len - 2);
				for (let i = startIdx; i < len; i++) {
					const words = pathParts[i].toLowerCase().split(/[-_]/).filter(Boolean);
					combinedName += words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join("");
				}
				const pascalName = combinedName || "GeneratedComponent";

				// 🎯 [버그 수정 포인트] 폴더 구조의 하이픈(-)을 언더바로 바꾸지 않고 실제 폴더명 그대로 유지합니다.
				// 기존: const sanitizedParts = pathParts.map(part => part.replace(/-/g, "_"));
				// 기존: const fullFolderPath = sanitizedParts.join("/");

				const fullFolderPath = pathParts.join("/"); // ⭕ 실제 물리 폴더 구조(nine/query-aaa) 그대로 유지

				// 사용자 프로젝트 루트 기준 상대 경로 매핑
				const componentPath = `${fullFolderPath}/${pascalName}.jsx`;

				dynamicRoutes.push({
					path: menu.path,
					Component: lazyLoad(componentPath)
				});
			}
		});
	}

	// 🎯 [404 해결 포인트] 정의되지 않은 모든 주소(*)는 라우터 레벨에서 404 매핑 컴포넌트로 리다이렉트
	dynamicRoutes.push({ path: "*", Component: Custom404 ? Custom404 : Default404 });
	return dynamicRoutes;
};

// ==========================================
// 2. 내부 기능 B: 에러 바운더리 및 CSS 스타일
// ==========================================
export const NineExceptionStyles = {
	container: {
		minHeight: '100%',
		flexGrow: 1,
		padding: '25px',
		background: '#121314',
		fontFamily: 'Consolas, Monaco, "Courier New", monospace',
		fontSize: '14px',
		textAlign: 'left',
		boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
		display: 'flex',
		flexDirection: 'column',
		gap: '10px',
		lineHeight: '1.5'
	},
	systemError: { color: '#999', fontWeight: 'bold', margin: '0', padding: '0', display: 'block' },
	pre: { background: 'transparent', color: '#666', padding: '0', margin: '0', border: 'none', overflowX: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 'inherit', display: 'block' },
	locationRow: { color: '#999', margin: '0', padding: '0', display: 'block', fontFamily: 'inherit', fontSize: 'inherit' },
	footer: { margin: '0', padding: '0', display: 'none' },
	promptRow: { margin: '0', padding: '0', display: 'block', color: '#999' },
	cliLink: { color: '#38A169', padding: '0', fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 'bold', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px' }
};

class NineExceptionHook extends React.Component {
	constructor(props) {
		super(props);
		this.state = { hasError: false, error: null, reportStatus: 'idle', errorInfo: null };
		this.lastPath = window.location.pathname;
		this.handleLocationChange = this.handleLocationChange.bind(this);
		this.handleReport = this.handleReport.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
	}
	static getDerivedStateFromError(error) { return { hasError: true, error, reportStatus: 'idle' }; }
	componentDidCatch(error, errorInfo) {
		this.setState({ errorInfo: errorInfo || null });
		if (this.props.onCatch) this.props.onCatch(error, errorInfo);
	}
	componentDidMount() {
		window.addEventListener('popstate', this.handleLocationChange);
		document.addEventListener('click', this.handleLocationChange, true);
		window.addEventListener('keydown', this.handleKeyDown);
	}
	componentWillUnmount() {
		window.removeEventListener('popstate', this.handleLocationChange);
		document.removeEventListener('click', this.handleLocationChange, true);
		window.removeEventListener('keydown', this.handleKeyDown);
	}
	handleKeyDown(e) {
		if (this.state.hasError && this.state.reportStatus === 'idle') {
			if (e.key === 'y' || e.key === 'Y') { e.preventDefault(); this.handleReport(); }
		}
	}
	handleLocationChange() {
		setTimeout(() => {
			if (this.state.hasError && this.lastPath !== window.location.pathname) {
				this.lastPath = window.location.pathname;
				this.setState({ hasError: false, error: null, reportStatus: 'idle', errorInfo: null });
			}
		}, 10);
	}
	handleReport() {
		if (this.state.reportStatus !== 'idle') return;
		this.setState({ reportStatus: 'sending' });
		const errorMessage = this.state.error?.message || String(this.state.error);
		setTimeout(() => {
			if (window.triggerAutoRecovery) window.triggerAutoRecovery(errorMessage);
			this.setState({ reportStatus: 'success' });
		}, 600);
	}
	render() {
		if (this.state.hasError) {
			if (this.props.fallback) return this.props.fallback(this.state.error);
			let errorMessage = '';
			if (this.state.error) {
				const errorName = this.state.error.name ? `[${this.state.error.name}] ` : '';
				const mainMessage = this.state.error.message || String(this.state.error);
				if (this.state.error.stack) {
					const stackLines = this.state.error.stack.split('\n');
					errorMessage = stackLines[0].includes(mainMessage) ? stackLines[0] : `${errorName}${mainMessage}`;
				} else { errorMessage = `${errorName}${mainMessage}`; }
			} else { errorMessage = 'Unknown runtime exception occurred.'; }

			const customStyles = this.props.styles || {};
			let errorLocation = '';
			if (this.state.errorInfo?.componentStack) {
				const lines = this.state.errorInfo.componentStack.trim().split('\n');
				const targetLine = lines[0] || '';
				const match = targetLine.match(/at\s+(\w+)\s+\((.*)\)/) || targetLine.match(/at\s+(.*)/);
				if (match) {
					const componentName = match[1];
					let rawPath = match[2] || '';
					if (rawPath.includes('http://') || rawPath.includes('https://')) {
						rawPath = rawPath.replace(/^https?:\/\/[^\/]+/, '');
					}
					errorLocation = rawPath ? `at ${componentName} (${rawPath})` : `at ${componentName}`;
				} else { errorLocation = targetLine.trim(); }
			}

			return React.createElement(
				'div',
				{ style: { ...NineExceptionStyles.container, ...customStyles.container, ...this.props.containerStyle } },
				React.createElement('div', { style: NineExceptionStyles.systemError }, '[SYSTEM] Component render error detected.'),
				React.createElement('pre', { style: NineExceptionStyles.pre }, errorMessage),
				errorLocation && React.createElement('div', { style: NineExceptionStyles.locationRow }, errorLocation),
				React.createElement(
					'div',
					{ style: NineExceptionStyles.footer },
					this.state.reportStatus === 'idle' && React.createElement('div', { style: NineExceptionStyles.promptRow }, 'Send error log to Control Tower (', React.createElement('span', { style: NineExceptionStyles.cliLink, onClick: this.handleReport }, 'y'), '/n)?'),
					this.state.reportStatus === 'sending' && React.createElement('div', { style: { color: '#ED8936' } }, '>> Connecting to Control Tower... Sending payload.'),
					this.state.reportStatus === 'success' && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, React.createElement('div', { style: { color: '#38A169', fontWeight: 'bold' } }, '>> Transmit complete. Core engine initialized.'), React.createElement('div', { style: { color: '#A0AEC0', fontStyle: 'italic', fontSize: '13px' } }, 'AI가 소스 코드를 재수정하는 동안 잠시만 기다려주세요...'))
				)
			);
		}
		return this.props.children;
	}
}

export function NineHook({ children, menuData, views, error404, onCatch, fallback, styles, containerStyle }) {
	// 🎯 꼼수 완전 제거: 오직 주입받은 menuData가 변경될 때만 리액트가 라우터를 동적 재구성
	const dynamicRoutes = createDynamicRoutes(menuData, views, error404);

	return React.createElement(
		ScreenProvider,
		{ menuData },
		React.createElement(
			NineExceptionHook,
			{ onCatch, fallback, styles, containerStyle },

			// LeftMenu 레이아웃 자식 출력 (부팅 딜레이 없이 즉시 렌더링)
			children,

			// 데이터가 존재할 때 정석대로 라우터 구역 활성화
			menuData && menuData.length > 0 ? React.createElement(
				Suspense,
				{ fallback: React.createElement('div', { style: { padding: '25px', color: '#666', fontFamily: 'monospace' } }, '>> Loading component matrix...') },
				React.createElement(
					Routes,
					null,
					dynamicRoutes.map((route) =>
						React.createElement(Route, {
							key: route.path,
							path: route.path,
							element: React.createElement(route.Component, { key: route.path })
						})
					)
				)
			) : React.createElement('div', { style: { padding: '25px', color: '#444', fontFamily: 'monospace' } }, '>> Database route matrix empty.')
		)
	);
}

export default NineHook;