'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

const callStatus = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'status',
	expect: {}
});

const callCheck = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'check',
	expect: {}
});

const callStartPrepare = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'start_prepare',
	expect: {}
});

const callProgress = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'progress',
	expect: {}
});

const callCancel = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'cancel',
	expect: {}
});

const callFlash = rpc.declare({
	object: 'luci.renzic_upgrade',
	method: 'flash',
	params: [ 'keep' ],
	expect: {}
});

function formatMiB(bytes) {
	if (!bytes || bytes <= 0) return '0.00 MiB';
	return (bytes / 1048576).toFixed(2) + ' MiB';
}

function formatSpeed(bps) {
	if (!bps || bps <= 0) return '';
	if (bps >= 1048576) return (bps / 1048576).toFixed(2) + ' MB/s';
	return (bps / 1024).toFixed(0) + ' KB/s';
}

function formatDate(iso) {
	if (!iso) return '-';
	try {
		return new Date(iso).toLocaleString();
	} catch (e) {
		return iso;
	}
}

function makeLoadingRow(text, extraStyle) {
	return E('div', { 'class': 'renzic-loading', 'style': extraStyle || '' }, [
		E('span', { 'class': 'renzic-spinner' }),
		E('span', {}, text)
	]);
}

return view.extend({
	pollFn: null,
	latestInfo: null,
	statusInfo: null,
	lastSampleBytes: 0,
	lastSampleTime: 0,
	lastSampleRoute: '',
	lastSpeedBps: 0,

	load: function() {
		return Promise.all([
			callStatus(),
			callProgress()
		]);
	},

	render: function(data) {
		this.statusInfo = data[0] || {};
		const initialProgress = data[1] || { stage: 'idle' };
		const st = this.statusInfo;
		const repoUrl = st.repo ? ('https://github.com/' + st.repo + '/releases') : '#';

		const remoteBox = E('div', { 'id': 'renzic-remote-box', 'style': 'margin-top: 8px;' }, [
			E('p', { 'style': 'opacity: 0.75;' }, '点击下方「检查 GitHub 更新」即可实时拉取最新 Release 信息。')
		]);

		const progressBox = E('div', { 'id': 'renzic-progress-box', 'style': 'margin-top: 12px;' });

		const checkBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'id': 'renzic-btn-check',
			'click': ui.createHandlerFn(this, 'handleCheck')
		}, '检查 GitHub 更新');

		const prepareBtn = E('button', {
			'class': 'cbi-button cbi-button-apply',
			'id': 'renzic-btn-prepare',
			'style': 'margin-left: 8px; display: none;',
			'click': ui.createHandlerFn(this, 'handleStartPrepare')
		}, '下载并校验固件');

		const cancelBtn = E('button', {
			'class': 'cbi-button cbi-button-reset',
			'id': 'renzic-btn-cancel',
			'style': 'margin-left: 8px; display: none;',
			'click': ui.createHandlerFn(this, 'handleCancel')
		}, '取消 / 清理缓存');

		const infoTable = E('table', { 'class': 'table' }, [
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left', 'width': '30%' }, '当前固件版本'),
				E('td', { 'class': 'td left' }, E('strong', {}, st.current_tag || 'unknown'))
			]),
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, '系统基准 / 内核'),
				E('td', { 'class': 'td left' }, 'OpenWrt ' + (st.dist || '-') + ' / Linux ' + (st.kernel || '-'))
			]),
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, '构建时间'),
				E('td', { 'class': 'td left' }, st.build_date || '-')
			]),
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, '目标机型'),
				E('td', { 'class': 'td left' }, (st.model || '-') + ' (' + (st.board || '-') + ')')
			]),
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, '可用空间'),
				E('td', { 'class': 'td left' }, '/overlay 剩余 ' + (st.overlay_avail || '?') + ' / 总计 ' + (st.overlay_total || '?') + '，/tmp 剩余 ' + (st.tmp_avail || '?'))
			]),
			E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, '更新源仓库'),
				E('td', { 'class': 'td left' }, st.repo
					? E('a', { 'href': repoUrl, 'target': '_blank', 'rel': 'noopener noreferrer' }, st.repo)
					: '未配置')
			])
		]);

		const styleEl = E('style', {},
			'@keyframes renzic-spin{to{transform:rotate(360deg)}}' +
			'.renzic-loading{display:inline-flex;align-items:center;gap:8px;margin:0;padding:0;line-height:1.5;}' +
			'.renzic-spinner{display:inline-block;width:14px;height:14px;flex:0 0 14px;border-radius:50%;' +
			'border:2px solid rgba(59,130,246,0.28);border-top-color:#3b82f6;animation:renzic-spin 0.8s linear infinite;}'
		);

		const container = E('div', { 'class': 'cbi-map' }, [
			styleEl,
			E('h2', {}, 'OpenWrt · Renzic Edition 固件在线更新'),
			E('div', { 'class': 'cbi-map-descr' },
				'直接从RenzicStone的 GitHub Releases 拉取专属 WR30U 固件，刷入前自动执行 SHA256 哈希核验与 sysupgrade -T 机型兼容性预检。也可随时在 SSH 运行 renzic-upgrade check / renzic-upgrade run。'),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '当前固件信息'),
				infoTable
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '云端版本检查与升级'),
				E('div', { 'style': 'margin-bottom: 10px;' }, [ checkBtn, prepareBtn, cancelBtn ]),
				remoteBox,
				progressBox
			])
		]);

		// Sync initial worker state & auto-check latest release cleanly (inside this page only, never homepage)
		setTimeout(L.bind(function() {
			this.renderProgress(initialProgress);
			if (initialProgress.running) {
				this.startPolling();
			}
			this.handleCheck();
		}, this), 50);

		return container;
	},

	handleCheck: function() {
		const box = document.getElementById('renzic-remote-box');
		const prepBtn = document.getElementById('renzic-btn-prepare');
		if (box) {
			box.innerHTML = '';
			box.appendChild(makeLoadingRow('正在查询 GitHub Releases 最新版本...'));
		}

		return callCheck().then(L.bind(function(res) {
			this.latestInfo = res;
			if (!box) return;
			box.innerHTML = '';

			if (!res || !res.ok) {
				box.appendChild(E('div', { 'class': 'alert-message warning' },
					'检查更新失败：' + ((res && res.error) ? res.error : '未知错误')));
				return;
			}

			const badge = res.up_to_date
				? E('span', { 'style': 'display:inline-block;padding:2px 8px;border-radius:4px;background:rgba(34,197,94,0.18);color:#22c55e;font-weight:600;margin-left:8px;' }, '已是最新版本')
				: E('span', { 'style': 'display:inline-block;padding:2px 8px;border-radius:4px;background:rgba(59,130,246,0.2);color:#3b82f6;font-weight:600;margin-left:8px;' }, '发现新版本');

			const tbl = E('table', { 'class': 'table' }, [
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left', 'width': '30%' }, 'GitHub 最新版本'),
					E('td', { 'class': 'td left' }, [
						E('a', { 'href': res.html_url || '#', 'target': '_blank', 'rel': 'noopener noreferrer' },
							E('strong', {}, res.latest_tag || '-')),
						badge
					])
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left' }, '发布标题 / 时间'),
					E('td', { 'class': 'td left' }, (res.latest_name || '-') + '（' + formatDate(res.published_at) + '）')
				]),
				E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left' }, '固件镜像大小'),
					E('td', { 'class': 'td left' }, formatMiB(res.asset_size))
				])
			]);

			box.appendChild(tbl);

			if (res.body) {
				box.appendChild(E('details', { 'style': 'margin-top: 8px;' }, [
					E('summary', { 'style': 'cursor: pointer; opacity: 0.85;' }, '查看 Release 发布说明'),
					E('pre', { 'style': 'margin-top: 6px; padding: 10px; border-radius: 6px; overflow-x: auto; white-space: pre-wrap; font-size: 12px; border: 1px solid rgba(128,128,128,0.3);' }, res.body)
				]));
			}

			if (prepBtn) {
				prepBtn.style.display = '';
				prepBtn.textContent = res.up_to_date ? '重新下载并校验当前版本' : ('下载并校验 ' + res.latest_tag);
			}
		}, this)).catch(function(err) {
			if (box) {
				box.innerHTML = '';
				box.appendChild(E('div', { 'class': 'alert-message warning' }, 'RPC 调用异常：' + String(err)));
			}
		});
	},

	handleStartPrepare: function() {
		return callStartPrepare().then(L.bind(function(res) {
			if (!res || !res.ok) {
				ui.addNotification(null, E('p', '启动下载失败：' + ((res && res.error) ? res.error : '未知错误')), 'warning');
				return;
			}
			this.startPolling();
			return callProgress().then(L.bind(this.renderProgress, this));
		}, this));
	},

	handleCancel: function() {
		this.stopPolling();
		return callCancel().then(L.bind(function() {
			this.renderProgress({ stage: 'idle' });
		}, this));
	},

	startPolling: function() {
		if (this.pollFn) return;
		this.pollFn = L.bind(function() {
			return callProgress().then(L.bind(function(p) {
				this.renderProgress(p);
				if (!p || !p.running) {
					this.stopPolling();
				}
			}, this));
		}, this);
		poll.add(this.pollFn, 1.5);
		poll.start();
	},

	stopPolling: function() {
		if (this.pollFn) {
			poll.remove(this.pollFn);
			this.pollFn = null;
		}
	},

	renderProgress: function(p) {
		const box = document.getElementById('renzic-progress-box');
		const cancelBtn = document.getElementById('renzic-btn-cancel');
		const prepBtn = document.getElementById('renzic-btn-prepare');
		if (!box) return;
		box.innerHTML = '';

		const stage = (p && p.stage) ? p.stage : 'idle';
		if (cancelBtn) {
			cancelBtn.style.display = (stage === 'idle') ? 'none' : '';
		}
		if (prepBtn) {
			prepBtn.disabled = !!(p && p.running);
		}

		if (stage === 'idle') {
			this.lastSampleBytes = 0;
			this.lastSampleTime = 0;
			this.lastSampleRoute = '';
			this.lastSpeedBps = 0;
			return;
		}

		if (stage === 'error') {
			box.appendChild(E('div', { 'class': 'alert-message warning' }, [
				E('strong', {}, '准备固件失败：'),
				E('span', {}, p.message || '未知错误')
			]));
			return;
		}

		if (stage === 'ready') {
			const keepCb = E('input', {
				'type': 'checkbox',
				'id': 'renzic-keep-cfg',
				'checked': 'checked',
				'style': 'margin-right: 6px;'
			});

			const flashBtn = E('button', {
				'class': 'cbi-button cbi-button-negative',
				'style': 'margin-top: 10px;',
				'click': ui.createHandlerFn(this, 'handleConfirmFlash', p)
			}, '立即刷入 ' + (p.tag || '固件'));

			box.appendChild(E('div', { 'style': 'padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(34,197,94,0.45); background: rgba(34,197,94,0.08);' }, [
				E('div', { 'style': 'font-weight: 600; color: #22c55e; margin-bottom: 6px;' },
					'已就绪：' + (p.tag || '') + ' — ' + (p.message || '校验通过')),
				E('div', { 'style': 'font-size: 12px; opacity: 0.85; word-break: break-all; margin-bottom: 8px;' },
					'文件体积：' + formatMiB(p.downloaded_bytes) + ' | SHA256：' + (p.sha256 || '-')),
				E('label', { 'style': 'display: inline-flex; align-items: center; cursor: pointer;' }, [
					keepCb,
					E('span', {}, '保留当前配置（推荐：保留 AdGuard Home 规则、Wi-Fi、防火墙、静态租约与代理配置）')
				]),
				E('div', {}, [ flashBtn ])
			]));
			return;
		}

		// In-progress stages
		const dl = p.downloaded_bytes || 0;
		const tot = p.total_bytes || 0;
		const pct = (tot > 0) ? Math.min(100, Math.round(dl * 100 / tot)) : 0;
		const curRoute = p.route || '';
		const now = Date.now();
		const isDl = (stage === 'downloading_bin' || stage === 'downloading_shards');
		if (isDl && dl > 0) {
			if (this.lastSampleTime > 0 && curRoute === this.lastSampleRoute && dl >= this.lastSampleBytes) {
				const dt = (now - this.lastSampleTime) / 1000;
				if (dt >= 0.5) {
					this.lastSpeedBps = (dl - this.lastSampleBytes) / dt;
				}
			} else {
				this.lastSpeedBps = 0;
			}
			this.lastSampleBytes = dl;
			this.lastSampleTime = now;
			this.lastSampleRoute = curRoute;
		} else {
			this.lastSampleBytes = 0;
			this.lastSampleTime = 0;
			this.lastSampleRoute = curRoute;
			this.lastSpeedBps = 0;
		}

		const speedStr = (isDl && this.lastSpeedBps > 0)
			? (' | 速率：' + formatSpeed(this.lastSpeedBps))
			: '';
		const routeText = curRoute ? (' | 路线：' + curRoute) : '';

		box.appendChild(E('div', { 'style': 'padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(59,130,246,0.4); background: rgba(59,130,246,0.08);' }, [
			makeLoadingRow(p.message || '正在处理中...', 'margin-bottom: 8px;'),
			E('div', { 'style': 'height: 8px; width: 100%; border-radius: 4px; background: rgba(128,128,128,0.25); overflow: hidden;' }, [
				E('div', { 'style': 'height: 100%; width: ' + pct + '%; background: #3b82f6; transition: width 0.3s ease;' })
			]),
			E('div', { 'style': 'margin-top: 6px; font-size: 12px; opacity: 0.85;' },
				(tot > 0 && dl > 0 ? ('进度：' + formatMiB(dl) + ' / ' + formatMiB(tot) + '（' + pct + '%）') : '准备中...') + speedStr + routeText)
		]));
	},

	handleConfirmFlash: function(p) {
		const keepEl = document.getElementById('renzic-keep-cfg');
		const keep = keepEl ? !!keepEl.checked : true;
		const modeText = keep
			? '保留当前配置升级（推荐）'
			: '清空所有配置全新刷入（路由器将恢复默认 IP 192.168.58.1 与默认密码！）';

		ui.showModal('确认刷入固件', [
			E('p', {}, '即将刷入版本：' + (p.tag || '-') + '（' + formatMiB(p.downloaded_bytes) + '）'),
			E('p', { 'style': 'font-size: 12px; word-break: break-all; opacity: 0.85;' }, 'SHA256：' + (p.sha256 || '-')),
			E('p', { 'style': keep ? '' : 'color: #ef4444; font-weight: 600;' }, '刷入模式：' + modeText),
			E('p', { 'style': 'color: #f59e0b;' }, '刷写与重启约需 60–90 秒，期间请绝对不要给路由器断电！'),
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'cbi-button',
					'click': ui.hideModal
				}, '取消'),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-negative',
					'click': ui.createHandlerFn(this, 'handleDoFlash', keep)
				}, '确认刷入并重启')
			])
		]);
	},

	handleDoFlash: function(keep) {
		ui.hideModal();
		ui.showModal('正在刷入固件并重启…', [
			makeLoadingRow('正在复核 SHA256 并触发 sysupgrade，请勿关闭电源。路由器重启完成后页面将自动重新连接。')
		]);

		return callFlash(keep).then(function(res) {
			if (!res || !res.ok) {
				ui.hideModal();
				ui.addNotification(null, E('p', '触发刷入失败：' + ((res && res.error) ? res.error : '未知错误')), 'warning');
				return;
			}
			if (keep) {
				ui.awaitReconnect();
			} else {
				ui.awaitReconnect('192.168.58.1');
			}
		}).catch(function(err) {
			ui.hideModal();
			ui.addNotification(null, E('p', '刷入请求异常：' + String(err)), 'warning');
		});
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
