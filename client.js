/**
 * Client half of the stat-show-float bundle.
 *
 * One minimal floating card replaces the per-Turn usage row and every composer
 * statistics control. The brief shows four readings only — context occupancy,
 * this Turn's output speed, the session token total, and the session cost.
 * Detail expands in place with this Turn's and the session's per-model tokens,
 * costs, timing, and turn statistics. Token counts are merged into K/M/B.
 */
window.__ModuleLoader__.load({
  id: 'dsh-stat-show-float',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    const BUILTIN_PRICES = {
      'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
      'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
    }
    const MODEL_ALIASES = {
      'deepseek-v4-flash': 'deepseek-flash',
      'deepseek-v4-flash-vision-exp': 'deepseek-flash',
    }
    const PRICES_URL = '/plugin/stat-show-float/prices'
    const EFFECTS_URL = '/plugin/stat-show-float/effects'
    const STORAGE = {
      position: 'stat-show-float.position',
      size: 'stat-show-float.size.v5',
      collapsed: 'stat-show-float.collapsed',
      effect: 'stat-show-float.effect.v3',
    }
    const BUILTIN_EFFECTS = [
      { id: 'orbit', label: { zh: '边缘流光', en: 'Orbit light' } },
      { id: 'flow', label: { zh: '极轻流光', en: 'Subtle flow' } },
      { id: 'breathe', label: { zh: '呼吸光晕', en: 'Breathing glow' } },
      { id: 'scanline', label: { zh: '扫描线', en: 'Scanline' } },
      { id: 'aurora', label: { zh: '极光', en: 'Aurora' } },
      { id: 'prism', label: { zh: '棱镜', en: 'Prism' } },
      { id: 'neon', label: { zh: '霓虹', en: 'Neon' } },
      { id: 'shimmer', label: { zh: '扫光', en: 'Shimmer' } },
      { id: 'none', label: { zh: '无动画', en: 'None' } },
    ]
    /** Size floor and defaults: the detail pane needs more room than the bare brief. */
    const SIZE = {
      minWidth: 320,
      briefMinHeight: 200,
      detailMinHeight: 320,
      defaultWidth: 320,
      defaultBriefHeight: null,
    }
    /** Calendar-roll duration; the cleanup timer trails the CSS animation slightly. */
    const TICK_MS = 800

    const isZh = (typeof navigator === 'object' && typeof navigator.language === 'string'
      ? navigator.language.toLowerCase().startsWith('zh')
      : false)
    const LANG = isZh ? 'zh' : 'en'

    const zh = {
      'window.title': '用量',
      'window.turn': '第 {turn} 轮',
      'window.turnShort': '第 {turn} 轮',
      'window.inProgress': '本轮进行中',
      'window.previous': '上轮',
      'window.context': '上下文占用',
      'window.speed': '输出速度',
      'window.tokens': 'Token 总量',
      'window.cost': '费用',
      'window.detail': '详情',
      'window.less': '收起',
      'window.settings': '设置',
      'window.back': '返回',
      'window.collapse': '收起浮窗',
      'window.expand': '展开浮窗',
      'window.waiting': '等待宿主投影…',
      'window.noTurn': '还没有已完成的轮次',
      'window.thisTurn': '本轮',
      'window.sessionTotal': '合计',
      'window.withSubagents': '含 {count} 个子会话',
      'window.input': '输入',
      'window.cacheRead': '缓存读',
      'window.cacheWrite': '缓存写',
      'window.output': '输出',
      'window.reasoning': '推理',
      'window.cacheHit': '缓存命中',
      'window.turnCost': '本轮费用',
      'window.turnTime': '本轮用时',
      'window.turnSpeed': '本轮速度',
      'window.turns': '轮次',
      'window.steps': '步',
      'window.turnStepValue': '{turns} 轮 · {steps} 步',
      'window.avgTokens': '轮均 token',
      'window.totalTime': '总用时',
      'window.llmTime': '模型用时',
      'window.toolTime': '工具用时',
      'window.ttft': '首 token 平均',
      'window.sessionSpeed': '会话速度',
      'window.system': '系统',
      'window.tools': '工具',
      'window.messages': '对话',
      'window.contextUsed': '已用',
      'window.usedOf': '{used} / {window}',
      'window.unknownModel': '未知模型',
      'window.effect': '动态效果',
      'window.priceTable': '计费单价',
      'window.addModel': '添加模型',
      'window.modelId': '模型 ID',
      'window.save': '保存',
      'window.reset': '恢复默认',
      'window.saved': '已保存',
      'window.saveFailed': '保存失败',
      'window.invalid': '单价格式不正确',
      'window.priceHint': '人民币 / 百万 token，按高峰价填写；空闲 ×{factor}。',
      'window.pricePath': '文件：{path}',
      'window.diagnostics': '诊断',
      'window.hostReady': '宿主投影已就绪',
      'window.hostMissing': '宿主投影未就绪',
      'window.pricesReady': '价格表已加载',
      'window.pricesUnavailable': '价格表路由不可用，使用内置价目',
      'window.projectionOutdated': '宿主投影版本过旧，需要重启 Harness',
      'window.hiddenOk': '原统计已隐藏',
      'window.hiddenWarn': '未能隐藏：{selectors}',
      'window.effectFailed': '效果文件加载失败',
      'window.partialCost': '部分模型未收录，合计仅含已知部分',
      'window.partial': '部分未收录',
      'window.resize': '拖动调整大小（双击恢复默认）',
      'window.pillHint': '点击展开，拖动移动',
      'window.collapsedAria': '费用 {cost}，上下文占用 {percent}%，点击展开',
      'window.dragHint': '拖动移动位置',
    }

    const en = {
      'window.title': 'Usage',
      'window.turn': 'Turn {turn}',
      'window.turnShort': 'Turn {turn}',
      'window.inProgress': 'turn in progress',
      'window.previous': 'last turn',
      'window.context': 'Context',
      'window.speed': 'Output speed',
      'window.tokens': 'Total tokens',
      'window.cost': 'Cost',
      'window.detail': 'Details',
      'window.less': 'Less',
      'window.settings': 'Settings',
      'window.back': 'Back',
      'window.collapse': 'Collapse',
      'window.expand': 'Expand',
      'window.waiting': 'Waiting for the host projection…',
      'window.noTurn': 'No completed turn yet',
      'window.thisTurn': 'This turn',
      'window.sessionTotal': 'Total',
      'window.withSubagents': 'incl. {count} subagents',
      'window.input': 'Input',
      'window.cacheRead': 'Cache read',
      'window.cacheWrite': 'Cache write',
      'window.output': 'Output',
      'window.reasoning': 'Reasoning',
      'window.cacheHit': 'Cache hit',
      'window.turnCost': 'Turn cost',
      'window.turnTime': 'Turn time',
      'window.turnSpeed': 'Turn speed',
      'window.turns': 'Turns',
      'window.steps': 'steps',
      'window.turnStepValue': '{turns} turns · {steps} steps',
      'window.avgTokens': 'Avg tokens/turn',
      'window.totalTime': 'Total time',
      'window.llmTime': 'Model time',
      'window.toolTime': 'Tool time',
      'window.ttft': 'Avg TTFT',
      'window.sessionSpeed': 'Session speed',
      'window.system': 'System',
      'window.tools': 'Tools',
      'window.messages': 'Messages',
      'window.contextUsed': 'Used',
      'window.usedOf': '{used} / {window}',
      'window.unknownModel': 'Unknown model',
      'window.effect': 'Dynamic effect',
      'window.priceTable': 'Price table',
      'window.addModel': 'Add model',
      'window.modelId': 'Model ID',
      'window.save': 'Save',
      'window.reset': 'Reset',
      'window.saved': 'Saved',
      'window.saveFailed': 'Save failed',
      'window.invalid': 'Invalid rate',
      'window.priceHint': 'CNY per million tokens, entered as peak rates; off-peak ×{factor}.',
      'window.pricePath': 'File: {path}',
      'window.diagnostics': 'Diagnostics',
      'window.hostReady': 'Host projection ready',
      'window.hostMissing': 'Host projection missing',
      'window.pricesReady': 'Price table loaded',
      'window.pricesUnavailable': 'Price route unavailable; built-in rates',
      'window.projectionOutdated': 'Host projection is outdated; restart the harness',
      'window.hiddenOk': 'Original statistics hidden',
      'window.hiddenWarn': 'Could not hide: {selectors}',
      'window.effectFailed': 'Effect file failed to load',
      'window.partialCost': 'Some models are unpriced; the total covers the known ones',
      'window.partial': 'partly unpriced',
      'window.resize': 'Drag to resize (double-click to reset)',
      'window.pillHint': 'Click to expand, drag to move',
      'window.collapsedAria': 'Cost {cost}, context {percent}%, click to expand',
      'window.dragHint': 'Drag to move',
    }

    const DICT = LANG === 'zh' ? zh : en

    /** Translate one key, replacing `{name}` placeholders. */
    function t(key, vars) {
      const template = DICT[key] ?? key
      if (vars === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
      ))
    }

    /** Model id without a provider prefix. */
    function bareModel(model) {
      const raw = typeof model === 'string' ? model.trim().toLowerCase() : ''
      if (raw === '') return ''
      return raw.includes('/') ? raw.slice(raw.lastIndexOf('/') + 1) : raw
    }

    /** Resolve one model's peak rates from the effective document. */
    function priceFor(model, prices) {
      const key = bareModel(model)
      if (key === '') return null
      const aliased = prices?.aliases?.[key] ?? key
      return prices?.models?.[aliased] ?? prices?.models?.[key] ?? null
    }

    /** CNY cost of one bucket at its own peak flag. */
    function costOf(bucket, price, factor) {
      if (price === null || price === undefined) return null
      const scale = (bucket.peak ? 1 : (typeof factor === 'number' ? factor : 0.5)) / 1e6
      const missInput = bucket.input + bucket.cacheWrite
      return (missInput * price.cacheMiss + bucket.cacheRead * price.cacheHit + bucket.output * price.output) * scale
    }

    /** Sum token buckets. */
    function bucketTokens(bucket) {
      return bucket.input + bucket.cacheRead + bucket.cacheWrite + bucket.output
    }

    /** Merge priced buckets into one entry per model. */
    function groupModels(buckets, prices) {
      const models = new Map()
      for (const bucket of buckets) {
        const key = `${bucket.provider}\u0000${bucket.model}`
        let entry = models.get(key)
        if (entry === undefined) {
          entry = {
            key,
            provider: bucket.provider,
            model: bucket.model,
            label: bucket.model,
            tokens: 0,
            input: 0,
            cacheRead: 0,
            cacheWrite: 0,
            output: 0,
            reasoning: 0,
            cost: 0,
            costKnown: true,
            peak: bucket.peak,
          }
          models.set(key, entry)
        }
        entry.tokens += bucketTokens(bucket)
        entry.input += bucket.input
        entry.cacheRead += bucket.cacheRead
        entry.cacheWrite += bucket.cacheWrite
        entry.output += bucket.output
        entry.reasoning += bucket.reasoning
        const cost = typeof bucket.cost === 'number'
          ? bucket.cost
          : costOf(bucket, priceFor(bucket.model, prices), prices?.offPeakFactor)
        if (cost === null || cost === undefined) entry.costKnown = false
        else entry.cost += cost
        entry.peak = entry.peak === bucket.peak ? entry.peak : null
      }
      return [...models.values()]
    }

    /** Merge extra model rows into a base list keyed by provider/model. */
    function mergeModelEntries(base, extra) {
      const models = new Map()
      for (const entry of base) models.set(entry.key, { ...entry })
      for (const entry of extra) {
        const existing = models.get(entry.key)
        if (existing === undefined) {
          models.set(entry.key, { ...entry })
          continue
        }
        existing.tokens += entry.tokens
        existing.input += entry.input
        existing.cacheRead += entry.cacheRead
        existing.cacheWrite += entry.cacheWrite
        existing.output += entry.output
        existing.reasoning += entry.reasoning
        existing.cost += entry.cost
        existing.costKnown = existing.costKnown && entry.costKnown
        existing.peak = existing.peak === entry.peak ? existing.peak : null
      }
      return [...models.values()]
    }

    /** Price one Turn's buckets and aggregate its readings. */
    function priceTurn(turn, prices) {
      const buckets = (Array.isArray(turn.buckets) ? turn.buckets : []).map((bucket) => {
        const price = priceFor(bucket.model, prices)
        const cost = costOf(bucket, price, prices?.offPeakFactor)
        return {
          ...bucket,
          key: `${bucket.provider}\u0000${bucket.model}\u0000${bucket.peak ? 1 : 0}`,
          tokens: bucketTokens(bucket),
          cost,
          priced: cost !== null,
          label: bucket.model === '' ? '' : bucket.model,
        }
      }).sort((left, right) => {
        if (left.label !== right.label) return left.label < right.label ? -1 : 1
        return Number(left.peak) - Number(right.peak)
      })
      let tokens = 0
      let input = 0
      let cacheRead = 0
      let cacheWrite = 0
      let output = 0
      let reasoning = 0
      let cost = 0
      let costKnown = buckets.length > 0
      for (const bucket of buckets) {
        tokens += bucket.tokens
        input += bucket.input
        cacheRead += bucket.cacheRead
        cacheWrite += bucket.cacheWrite
        output += bucket.output
        reasoning += bucket.reasoning
        if (bucket.cost === null) costKnown = false
        else cost += bucket.cost
      }
      const prompt = input + cacheRead + cacheWrite
      const decodeMs = typeof turn.decodeMs === 'number' ? turn.decodeMs : 0
      const decodeTokens = typeof turn.decodeTokens === 'number' ? turn.decodeTokens : 0
      const startTime = typeof turn.startTime === 'number' ? turn.startTime : null
      const endTime = typeof turn.endTime === 'number' ? turn.endTime : null
      return {
        turn: turn.turn,
        startTime,
        endTime,
        decodeMs,
        decodeTokens,
        durationMs: startTime !== null && endTime !== null ? Math.max(0, endTime - startTime) : null,
        speed: decodeMs > 0 ? decodeTokens / (decodeMs / 1000) : null,
        buckets,
        models: groupModels(buckets, prices),
        tokens,
        input,
        cacheRead,
        cacheWrite,
        output,
        reasoning,
        cost,
        costKnown,
        cacheHit: prompt === 0 ? null : (cacheRead / prompt) * 100,
      }
    }

    /** K/M/B merged token count with two decimals; exact counts live in the title. */
    function formatCompactTokens(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const amount = Math.max(0, value)
      if (amount < 1000) return String(Math.round(amount))
      const scaled = (unit) => (amount / unit).toFixed(2)
      if (amount < 1e6) return `${scaled(1e3)}K`
      if (amount < 1e9) return `${scaled(1e6)}M`
      return `${scaled(1e9)}B`
    }

    /** Exact token count for a tooltip. */
    function formatExactTokens(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return ''
      return Math.round(value).toLocaleString(LANG === 'zh' ? 'zh-CN' : 'en-US')
    }

    /** Format one CNY amount; tiny amounts keep four decimals. */
    function formatCost(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      return `¥${Math.max(0, value).toFixed(2)}`
    }

    /** Format cost, marking a partly unpriced total. */
    function costText(cost, known) {
      if (!known && cost <= 0) return '—'
      return known ? formatCost(cost) : `${formatCost(cost)}+`
    }

    /** Format a percentage with one decimal. */
    function formatPercent(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      return `${Math.round(value * 10) / 10}%`
    }

    /** Format one wall time. */
    function formatDuration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—'
      if (ms < 1000) return `${Math.round(ms)}ms`
      const seconds = ms / 1000
      if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`
      const minutes = Math.floor(seconds / 60)
      const rest = Math.round(seconds % 60)
      return `${minutes}m ${rest}s`
    }

    /** Format one output speed. */
    function formatSpeed(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—'
      return value >= 10 ? `${Math.round(value)} tok/s` : `${Math.round(value * 10) / 10} tok/s`
    }

    /** Rough live token estimate from streamed text: CJK counts as one, other text as four chars. */
    function estimateStreamTokens(text) {
      if (typeof text !== 'string' || text === '') return 0
      const cjk = text.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)
      const cjkCount = cjk === null ? 0 : cjk.length
      return cjkCount + (text.length - cjkCount) / 4
    }

    /** Occupancy color: green below 35%, yellow through 70%, red above. */
    function contextColor(percent) {
      if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'var(--ufw-muted)'
      if (percent < 35) return 'var(--dsw-alias-state-success-primary,#22c55e)'
      if (percent <= 70) return 'var(--dsw-alias-state-warn-label,#eab308)'
      return 'var(--dsw-alias-state-error-primary,#ef4444)'
    }

    /** Bounded context occupancy, mirroring the composer meter. */
    function contextOccupancy(pressure) {
      const used = pressure?.projectedTokens ?? pressure?.pressureTokens
      const window = pressure?.contextWindow
      if (typeof used !== 'number' || !Number.isFinite(used)) return null
      if (typeof window !== 'number' || !Number.isFinite(window) || window <= 0) return null
      return { percent: Math.min(100, Math.round((used / window) * 100)), used, window }
    }

    /** Client-side peak flag for live estimates; holidays are handled host-side only. */
    function isPeakNow() {
      try {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Shanghai',
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(new Date())
        const field = (type) => parts.find((part) => part.type === type)?.value ?? ''
        const weekday = field('weekday')
        if (weekday === 'Sat' || weekday === 'Sun') return false
        const minutes = Number(field('hour')) * 60 + Number(field('minute'))
        return (minutes >= 9 * 60 && minutes < 12 * 60) || (minutes >= 14 * 60 && minutes < 18 * 60)
      } catch {
        return false
      }
    }

    /** Read one localStorage value. */
    function readStored(key) {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }

    /** Write one localStorage value. */
    function writeStored(key, value) {
      try {
        if (value === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
      } catch {
        // Storage can be unavailable; the card still works for this page life.
      }
    }

    /** Clamp one number. */
    function clamp(value, min, max) {
      return Math.min(Math.max(value, min), max)
    }

    /** Minimal data-card styling: thin borders, tabular figures, no heavy chrome. */
    const CSS = `
@property --ufw-orbit-angle{syntax:'<angle>';inherits:false;initial-value:0deg}
.ufw-root{position:fixed;z-index:2147481000;box-sizing:border-box;color:var(--dsw-alias-label-primary,#161616);font-family:var(--dsw-font-family,system-ui);font-size:12px;line-height:1.5;--ufw-accent:var(--dsw-alias-state-business-primary,#4d6bfe);--ufw-border:var(--dsw-alias-border-l1,rgba(0,0,0,.09));--ufw-muted:var(--dsw-alias-label-tertiary,#8a8f98);--ufw-secondary:var(--dsw-alias-label-secondary,#555)}
.ufw-card{position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:320px;height:auto;min-height:0;max-width:calc(100vw - 16px);max-height:calc(100vh - 32px);border:1px solid var(--ufw-border);border-radius:14px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));box-shadow:var(--dsw-elevation-panel,0 14px 36px rgba(0,0,0,.14));overflow:hidden}
.ufw-effect{position:absolute;inset:0;pointer-events:none;z-index:0;border-radius:inherit;overflow:hidden}
.ufw-main{position:relative;z-index:1;display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden}
.ufw-resize{position:absolute;z-index:3;width:14px;height:14px;touch-action:none}
.ufw-resize[data-corner="nw"]{left:0;top:0;cursor:nwse-resize}
.ufw-resize[data-corner="ne"]{right:0;top:0;cursor:nesw-resize}
.ufw-resize[data-corner="sw"]{left:0;bottom:0;cursor:nesw-resize}
.ufw-resize[data-corner="se"]{right:0;bottom:0;cursor:nwse-resize}
.ufw-resize[data-corner="se"]::before{content:"";position:absolute;right:3px;bottom:3px;width:8px;height:8px;border-right:1px solid var(--ufw-muted);border-bottom:1px solid var(--ufw-muted);border-bottom-right-radius:2px;opacity:.5}
.ufw-resize:hover::before{opacity:.9}
.ufw-head{display:flex;align-items:center;gap:6px;padding:9px 8px 3px 12px;cursor:grab;touch-action:none;user-select:none}
.ufw-head:active{cursor:grabbing}
.ufw-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--ufw-accent)}
.ufw-dot[data-live="true"]{animation:ufw-pulse 1.6s ease-in-out infinite}
.ufw-head-label{flex:none;font-size:11px;font-weight:600;letter-spacing:.01em}
.ufw-head-meta{flex:none;font-size:10.5px;color:var(--ufw-muted);font-variant-numeric:tabular-nums}
.ufw-spacer{flex:1;min-width:4px}
.ufw-icon{position:relative;z-index:4;flex:none;display:inline-grid;place-items:center;width:20px;height:20px;padding:0;border:none;border-radius:5px;background:transparent;color:var(--ufw-muted);cursor:pointer;font:inherit;font-size:12px}
.ufw-icon:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#161616)}
.ufw-icon:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:1px}
.ufw-brief{padding:0 12px 2px;flex:none}
.ufw-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--ufw-border)}
.ufw-row:first-child{border-top:none}
.ufw-row-label{flex:1;min-width:0;font-size:11px;color:var(--ufw-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ufw-row-value{flex:none;display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ufw-row-value[data-muted="true"]{color:var(--ufw-muted);font-weight:500}
.ufw-note{font-size:9.5px;font-weight:400;color:var(--ufw-muted);letter-spacing:0}
.ufw-ring{display:block;flex:none}
.ufw-ring-track{stroke:color-mix(in srgb,var(--ufw-accent) 18%,transparent)}
.ufw-ring-fill{stroke:var(--ufw-accent);transition:stroke-dasharray .3s ease}
.ufw-toggle{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;margin-top:2px;padding:6px 0 7px;border:none;border-top:1px solid var(--ufw-border);background:transparent;color:var(--ufw-muted);font:inherit;font-size:10.5px;cursor:pointer}
.ufw-toggle:hover{color:var(--ufw-secondary);background:color-mix(in srgb,var(--dsw-alias-label-primary,#161616) 3%,transparent)}
.ufw-toggle:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:-2px}
.ufw-chevron{display:block;flex:none;transition:transform .16s ease}
.ufw-chevron[data-open="true"]{transform:rotate(90deg)}
.ufw-detail{flex:1;min-height:0;max-height:none;overflow:auto;overscroll-behavior:contain;padding:0 12px 10px;border-top:1px solid var(--ufw-border)}
.ufw-section{padding:9px 0 4px}
.ufw-section + .ufw-section{border-top:1px solid var(--ufw-border)}
.ufw-section-title{display:flex;align-items:baseline;gap:6px;margin-bottom:3px;font-size:10.5px;font-weight:600;color:var(--ufw-secondary)}
.ufw-section-title .ufw-note{margin-left:auto}
.ufw-stats{display:grid;grid-template-columns:1fr 1fr;gap:2px 12px;padding:2px 0 5px}
.ufw-stat{display:flex;align-items:baseline;justify-content:space-between;gap:6px;min-width:0;font-size:10.5px}
.ufw-stat-label{color:var(--ufw-muted);white-space:nowrap}
.ufw-stat-value{color:var(--ufw-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.ufw-model{border:1px solid var(--ufw-border);border-radius:8px;margin:3px 0;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-label-primary,#161616) 2.5%,transparent)}
.ufw-model-head{display:flex;align-items:center;gap:6px;width:100%;padding:6px 8px;border:none;background:transparent;color:inherit;font:inherit;font-size:11px;text-align:left;cursor:pointer}
.ufw-model-head:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#161616) 4%,transparent)}
.ufw-model-head:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:-2px}
.ufw-model-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.ufw-model-total{flex:none;color:var(--ufw-muted);font-variant-numeric:tabular-nums}
.ufw-model-cost{flex:none;min-width:52px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.ufw-fields{padding:1px 8px 5px;border-top:1px solid var(--ufw-border)}
.ufw-field{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:3px 0;font-size:10.5px}
.ufw-field-label{color:var(--ufw-muted)}
.ufw-field-value{color:var(--ufw-secondary);font-variant-numeric:tabular-nums}
.ufw-context{padding:4px 0 2px}
.ufw-context-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--ufw-muted);font-variant-numeric:tabular-nums}
.ufw-stack{display:flex;height:3px;margin:5px 0 4px;border-radius:99px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-label-primary,#161616) 7%,transparent)}
.ufw-stack-seg{height:100%}
.ufw-stack-seg[data-key="system"]{background:var(--ufw-accent)}
.ufw-stack-seg[data-key="tools"]{background:var(--dsw-alias-state-warn-label,#b06a00);opacity:.75}
.ufw-stack-seg[data-key="messages"]{background:color-mix(in srgb,var(--dsw-alias-label-primary,#161616) 28%,transparent)}
.ufw-empty{padding:12px 0 10px;text-align:center;font-size:11px;color:var(--ufw-muted)}
.ufw-warn{margin-top:4px;font-size:10px;color:var(--dsw-alias-state-warn-label,#b06a00);overflow-wrap:anywhere}
.ufw-settings{flex:1;min-height:0;max-height:none;overflow:auto;padding:0 12px 10px}
.ufw-setting-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;font-size:11px}
.ufw-effect-grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:2px 0 4px}
.ufw-effect-btn{padding:5px 7px;border:1px solid var(--ufw-border);border-radius:7px;background:transparent;color:var(--ufw-secondary);font:inherit;font-size:10.5px;text-align:left;cursor:pointer}
.ufw-effect-btn[data-active="true"]{border-color:var(--ufw-accent);color:var(--ufw-accent);background:color-mix(in srgb,var(--ufw-accent) 8%,transparent)}
.ufw-effect-btn:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:1px}
.ufw-price-row{display:grid;grid-template-columns:minmax(0,1fr) 56px 56px 56px;gap:4px;align-items:center;margin-bottom:4px}
.ufw-price-model{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--ufw-secondary)}
.ufw-price-row input{box-sizing:border-box;width:100%;padding:3px 4px;border:1px solid var(--ufw-border);border-radius:5px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#161616);font:inherit;font-size:10.5px;font-variant-numeric:tabular-nums}
.ufw-price-row input:focus{outline:2px solid var(--ufw-accent);outline-offset:0}
.ufw-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.ufw-btn{padding:4px 9px;border:1px solid var(--ufw-border);border-radius:6px;background:transparent;color:var(--ufw-secondary);font:inherit;font-size:10.5px;cursor:pointer}
.ufw-btn[data-primary="true"]{border-color:var(--ufw-accent);color:var(--ufw-accent)}
.ufw-btn:disabled{opacity:.5;cursor:default}
.ufw-btn:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:1px}
.ufw-status{font-size:10px;color:var(--ufw-muted);padding:2px 0}
.ufw-status[data-error="true"]{color:var(--dsw-alias-state-error-primary,#c0392b)}
.ufw-add{display:flex;gap:4px;margin-top:4px}
.ufw-add input{flex:1;min-width:0;box-sizing:border-box;padding:3px 6px;border:1px solid var(--ufw-border);border-radius:5px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#161616);font:inherit;font-size:10.5px}
.ufw-add input:focus{outline:2px solid var(--ufw-accent);outline-offset:0}
.ufw-tick{position:relative;display:inline-grid;overflow:hidden;vertical-align:baseline;line-height:1.25;text-align:right;white-space:nowrap}
.ufw-tick-old{grid-area:1/1;display:block;white-space:nowrap;animation:ufw-tick-out ${TICK_MS}ms cubic-bezier(.2,.7,.2,1) both}
.ufw-tick-new{grid-area:1/1;display:block;white-space:nowrap;animation:ufw-tick-in ${TICK_MS}ms cubic-bezier(.2,.7,.2,1) both}
.ufw-tick-static{display:block;white-space:nowrap}
@keyframes ufw-tick-out{from{transform:translateY(0);opacity:1}to{transform:translateY(-100%);opacity:0}}
@keyframes ufw-tick-in{from{transform:translateY(100%);opacity:0}to{transform:translateY(0);opacity:1}}
.ufw-collapsed{position:relative;display:flex;align-items:baseline;gap:6px;padding:6px 11px;border:1px solid var(--ufw-border);border-radius:999px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));box-shadow:var(--dsw-elevation-panel,0 8px 22px rgba(0,0,0,.14));cursor:grab;touch-action:none;font:inherit;font-size:11.5px;color:var(--dsw-alias-label-primary,#161616);white-space:nowrap}
.ufw-collapsed > .ufw-collapsed-seg{position:relative;z-index:1}
.ufw-collapsed > .ufw-flow{z-index:0}
.ufw-collapsed:active{cursor:grabbing}
.ufw-collapsed-seg{display:inline-flex;align-items:baseline;gap:4px;white-space:nowrap}
.ufw-collapsed-seg .ufw-ring{align-self:center}
.ufw-collapsed-label{font-size:10px;font-weight:400;color:var(--ufw-muted)}
.ufw-collapsed-cost{font-variant-numeric:tabular-nums;font-weight:600}
.ufw-collapsed-percent{font-size:11px;color:var(--ufw-secondary);font-variant-numeric:tabular-nums}
.ufw-collapsed:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.ufw-collapsed:focus-visible{outline:2px solid var(--ufw-accent);outline-offset:2px}
.ufw-collapsed-label{color:var(--ufw-muted);font-size:10px}
.ufw-flow{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden}
.ufw-root[data-effect="flow"] .ufw-flow::before{content:"";position:absolute;inset:-1px;border-radius:inherit;background:conic-gradient(from 0deg,transparent 0deg,transparent 302deg,color-mix(in srgb,var(--ufw-accent) 55%,transparent) 330deg,transparent 352deg);animation:ufw-flow 7s linear infinite;padding:1px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;opacity:.7}
.ufw-root[data-effect="breathe"] .ufw-effect::before{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ufw-accent) 55%,transparent),inset 0 0 26px color-mix(in srgb,var(--ufw-accent) 28%,transparent);animation:ufw-breathe 3.6s ease-in-out infinite}
.ufw-root[data-effect="scanline"] .ufw-effect::after{content:"";position:absolute;left:0;right:0;height:45%;top:-45%;background:linear-gradient(to bottom,transparent,color-mix(in srgb,var(--ufw-accent) 24%,transparent),transparent);animation:ufw-scan 3.4s linear infinite}
.ufw-root[data-effect="orbit"] .ufw-effect::before,.ufw-root[data-effect="orbit"] .ufw-effect::after{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:5.6px;background:conic-gradient(from var(--ufw-orbit-angle),transparent 0deg 294deg,color-mix(in srgb,var(--ufw-accent) 12%,transparent) 312deg,color-mix(in srgb,var(--ufw-accent) 58%,transparent) 336deg,var(--ufw-accent) 348deg,#fff 352deg,transparent 357deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;animation:ufw-orbit 3.4s linear infinite}
.ufw-root[data-effect="orbit"] .ufw-effect::before{opacity:1}
.ufw-root[data-effect="orbit"] .ufw-effect::after{filter:blur(5px);opacity:.85}
.ufw-root[data-effect="aurora"] .ufw-effect::before{content:"";position:absolute;inset:-30%;background:radial-gradient(42% 60% at 18% 22%,color-mix(in srgb,var(--ufw-accent) 46%,transparent),transparent 72%),radial-gradient(48% 52% at 82% 28%,color-mix(in srgb,#7b61ff 34%,transparent),transparent 72%),radial-gradient(60% 60% at 50% 92%,color-mix(in srgb,#31d0aa 26%,transparent),transparent 74%);filter:blur(16px);opacity:.5;animation:ufw-aurora 12s ease-in-out infinite alternate}
.ufw-root[data-effect="prism"] .ufw-effect::before{content:"";position:absolute;inset:-1px;border-radius:inherit;background:conic-gradient(from 0deg,#ff5f6d,#ffc371,#47e5bc,#5aa9ff,#b06ab3,#ff5f6d);animation:ufw-flow 9s linear infinite;padding:1.5px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;opacity:.7}
.ufw-root[data-effect="neon"] .ufw-effect::before{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ufw-accent) 70%,transparent),inset 0 0 18px color-mix(in srgb,var(--ufw-accent) 45%,transparent);animation:ufw-neon 2.4s steps(1,end) infinite}
.ufw-root[data-effect="shimmer"] .ufw-effect::after{content:"";position:absolute;top:-60%;left:-80%;width:45%;height:220%;transform:rotate(22deg);background:linear-gradient(to right,transparent,color-mix(in srgb,var(--ufw-accent) 20%,transparent),transparent);animation:ufw-shimmer 5.5s ease-in-out infinite}
.ufw-root[data-effect="none"] .ufw-effect{display:none}
@keyframes ufw-flow{to{transform:rotate(360deg)}}
@keyframes ufw-breathe{0%,100%{opacity:.4}50%{opacity:1}}
@keyframes ufw-scan{from{transform:translateY(0)}to{transform:translateY(240%)}}
@keyframes ufw-aurora{0%{transform:translate3d(-4%,-2%,0) scale(1)}100%{transform:translate3d(4%,3%,0) scale(1.08)}}
@keyframes ufw-neon{0%,17%,23%,52%,57%,100%{opacity:1}20%,25%,55%{opacity:.35}}
@keyframes ufw-shimmer{0%{left:-80%}55%,100%{left:150%}}
@keyframes ufw-orbit{to{--ufw-orbit-angle:360deg}}
@keyframes ufw-pulse{0%,100%{opacity:.4}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.ufw-effect::before,.ufw-flow::before,.ufw-dot[data-live="true"]{animation:none!important}.ufw-tick-old{display:none}.ufw-tick-new{animation:none}}
.ufw-root[data-idle="true"] .ufw-tick-old{display:none}
.ufw-root[data-idle="true"] .ufw-tick-new{animation:none}
[data-composer-stats],[data-composer-stat],[data-composer-dock]{display:none!important}
[data-turn-tail] button[aria-haspopup="dialog"]{display:none!important}
[data-turn-tail] :is(span,div):has(>button[aria-haspopup="dialog"]){display:none!important}
.dsh-claude-inline-stats,.dsh-claude-footer-line,.dsh-claude-context-meter,[data-dsh-claude-context-meter]{display:none!important}
`

    /** One selector per original statistic surface we intend to hide. */
    const HIDE_TARGETS = [
      '[data-composer-stats]',
      '[data-composer-stat]',
      '[data-composer-dock]',
      '[data-turn-tail] button[aria-haspopup="dialog"]',
      '.dsh-claude-inline-stats',
      '.dsh-claude-footer-line',
      '.dsh-claude-context-meter',
      '[data-dsh-claude-context-meter]',
    ]

    /** Collect selectors whose targets still paint after the stylesheet applies. */
    function probeHidden() {
      const visible = []
      for (const selector of HIDE_TARGETS) {
        let nodes
        try {
          nodes = document.querySelectorAll(selector)
        } catch {
          continue
        }
        for (const node of nodes) {
          if (!(node instanceof Element)) continue
          if (node.getClientRects().length === 0) continue
          const style = window.getComputedStyle(node)
          if (style.display === 'none' || style.visibility === 'hidden') continue
          visible.push(selector)
          break
        }
      }
      return visible
    }

    /** Small context-occupancy ring; the fill color carries the 35/70 thresholds. */
    function ContextRing({ context, size = 14 }) {
      const percent = context === null ? 0 : Math.max(0, Math.min(100, context.percent))
      const radius = size / 2 - 1.4
      const circumference = 2 * Math.PI * radius
      const color = context === null ? 'var(--ufw-muted)' : contextColor(percent)
      return h('svg', {
        className: 'ufw-ring',
        viewBox: `0 0 ${size} ${size}`,
        width: String(size),
        height: String(size),
        'aria-hidden': 'true',
      }, [
        h('circle', {
          key: 'track',
          className: 'ufw-ring-track',
          cx: size / 2,
          cy: size / 2,
          r: radius,
          fill: 'none',
          strokeWidth: '1.8',
        }),
        h('circle', {
          key: 'fill',
          className: 'ufw-ring-fill',
          cx: size / 2,
          cy: size / 2,
          r: radius,
          fill: 'none',
          strokeWidth: '1.8',
          strokeLinecap: 'round',
          strokeDasharray: `${(circumference * percent) / 100} ${circumference}`,
          transform: `rotate(-90 ${size / 2} ${size / 2})`,
          style: { stroke: color },
        }),
      ])
    }

    /** Small chevron shared by disclosures. */
    function Chevron({ open }) {
      return h('svg', {
        className: 'ufw-chevron',
        'data-open': open ? 'true' : undefined,
        viewBox: '0 0 10 10',
        width: '9',
        height: '9',
        'aria-hidden': 'true',
      }, h('path', {
        d: 'M3 1.5 6.5 5 3 8.5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: '1.4',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    /** One model line with its token fields folded underneath. */
    function ModelRow({ entry }) {
      const [open, setOpen] = React.useState(false)
      const fields = [
        [t('window.input'), entry.input],
        entry.cacheRead > 0 ? [t('window.cacheRead'), entry.cacheRead] : null,
        entry.cacheWrite > 0 ? [t('window.cacheWrite'), entry.cacheWrite] : null,
        [t('window.output'), entry.output],
        entry.reasoning > 0 ? [t('window.reasoning'), entry.reasoning] : null,
      ].filter((field) => field !== null)
      return h('div', { className: 'ufw-model' }, [
        h('button', {
          key: 'head',
          type: 'button',
          className: 'ufw-model-head',
          'aria-expanded': open,
          onClick: () => setOpen((current) => !current),
        }, [
          h('span', { key: 'name', className: 'ufw-model-name', title: `${entry.provider}/${entry.model}` },
            entry.label === '' ? t('window.unknownModel') : entry.label),
          h('span', { key: 'tokens', className: 'ufw-model-total', title: formatExactTokens(entry.tokens) },
            h(SlideValue, { text: formatCompactTokens(entry.tokens) })),
          h('span', {
            key: 'cost',
            className: 'ufw-model-cost',
            title: entry.costKnown ? undefined : t('window.partialCost'),
          }, h(SlideValue, { text: costText(entry.cost, entry.costKnown) })),
          h(Chevron, { key: 'chevron', open }),
        ]),
        open ? h('div', { key: 'fields', className: 'ufw-fields' }, fields.map(([label, value], index) => h('div', {
          key: `${label}-${index}`,
          className: 'ufw-field',
        }, [
          h('span', { key: 'label', className: 'ufw-field-label' }, label),
          h('span', { key: 'value', className: 'ufw-field-value', title: formatExactTokens(value) },
            h(SlideValue, { text: formatCompactTokens(value) })),
        ]))) : null,
      ])
    }

    /** One label/value stat cell. */
    function Stat({ label, value, title }) {
      return h('div', { className: 'ufw-stat' }, [
        h('span', { key: 'label', className: 'ufw-stat-label' }, label),
        h('span', { key: 'value', className: 'ufw-stat-value', title }, h(SlideValue, { text: value })),
      ])
    }

    /** Roll one changed reading upward, calendar-style. */
    function SlideValue({ text }) {
      const [current, setCurrent] = React.useState(text)
      const [previous, setPrevious] = React.useState(null)
      const [animating, setAnimating] = React.useState(false)
      const lastRef = React.useRef(text)
      React.useEffect(() => {
        if (text === lastRef.current) return undefined
        const previousText = lastRef.current
        lastRef.current = text
        setPrevious(previousText)
        setCurrent(text)
        setAnimating(true)
        const timer = window.setTimeout(() => {
          setAnimating(false)
          setPrevious(null)
        }, TICK_MS + 20)
        return () => window.clearTimeout(timer)
      }, [text])
      return h('span', { className: 'ufw-tick' }, [
        animating && previous !== null
          ? h('span', { key: `old-${previous}`, className: 'ufw-tick-old' }, previous)
          : null,
        h('span', { key: `new-${current}`, className: animating ? 'ufw-tick-new' : 'ufw-tick-static' }, current),
      ])
    }

    /** One brief reading row. */
    function BriefRow({ label, value, note, ring, title }) {
      return h('div', { className: 'ufw-row' }, [
        h('span', { key: 'label', className: 'ufw-row-label' }, label),
        h('span', {
          key: 'value',
          className: 'ufw-row-value',
          'data-muted': value === '—' ? 'true' : undefined,
          title,
        }, [
          ring === undefined ? null : ring,
          h(SlideValue, { key: 'text', text: value }),
          note === undefined ? null : h('span', { key: 'note', className: 'ufw-note' }, note),
        ]),
      ])
    }

    /** The shared client service other plugins read through `ctx.statShowFloat`. */
    const service = (() => {
      let snapshot = null
      let effectSetter = null
      const listeners = new Set()
      return {
        current: () => snapshot,
        session: () => snapshot?.session ?? null,
        turn: (turn) => (snapshot?.turns ?? []).find((entry) => entry.turn === turn) ?? null,
        latest: () => snapshot?.displayTurn ?? null,
        prices: () => snapshot?.prices ?? null,
        effects: () => snapshot?.effects ?? [],
        effect: () => snapshot?.effect ?? 'orbit',
        setEffect: (id) => {
          if (effectSetter !== null) effectSetter(id)
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        __publish: (next) => {
          snapshot = next
          for (const listener of [...listeners]) {
            try {
              listener(next)
            } catch {
              // A consumer's failure must not break the card.
            }
          }
        },
        __bindEffect: (setter) => {
          effectSetter = setter
          return () => {
            if (effectSetter === setter) effectSetter = null
          }
        },
      }
    })()

    /** One floating card, mounted from a hidden session-scoped composer dock entry. */
    function FloatingUsage({ useProjection, useChat }) {
      const projected = useProjection('statShowFloat')
      const tokenUsageRaw = useProjection('tokenUsage')
      const sessionStatsRaw = useProjection('sessionStats')
      const pressure = useProjection('contextPressure')
      const breakdown = useProjection('contextBreakdown')
      const modelSelection = useProjection('modelSelection')
      const turnBoundary = useProjection('turnBoundary')

      const latestTurnNumber = useChat((snapshot) => {
        const order = snapshot?.timeline?.turnOrder
        return Array.isArray(order) && order.length > 0 ? order[order.length - 1] : -1
      })
      const latestTurnChatState = useChat((snapshot) => {
        const order = snapshot?.timeline?.turnOrder
        const turn = Array.isArray(order) && order.length > 0 ? order[order.length - 1] : -1
        if (turn < 0) return 'none'
        const location = snapshot?.timeline?.turns?.get?.(turn)
        if (location?.status === 'closed') return 'closed'
        if (location?.status === 'open') return 'open'
        const ends = snapshot?.legacy?.turnEnds
        if (ends !== undefined && typeof ends.has === 'function' && ends.has(turn)) return 'closed'
        return 'unknown'
      })
      const liveTokensRaw = useChat((snapshot) => {
        const order = snapshot?.timeline?.turnOrder
        const turn = Array.isArray(order) && order.length > 0 ? order[order.length - 1] : -1
        if (turn < 0) return -1
        const keys = snapshot?.locations?.getTurn?.(turn) ?? []
        let text = ''
        let running = false
        for (const key of keys) {
          const node = snapshot?.nodes?.get?.(key)
          if (node?.kind !== 'assistant-step') continue
          const data = node.data
          if (data?.status !== 'running') continue
          running = true
          for (const block of data.blocks ?? []) {
            if ((block.kind === 'text' || block.kind === 'reasoning') && typeof block.text === 'string') {
              text += block.text
            }
          }
        }
        return running ? estimateStreamTokens(text) : -1
      })

      const [priceDoc, setPriceDoc] = React.useState(() => ({
        currency: 'CNY',
        models: { ...BUILTIN_PRICES },
        aliases: { ...MODEL_ALIASES },
        offPeakFactor: 0.5,
        customModels: [],
        builtinModels: Object.keys(BUILTIN_PRICES),
        path: '$DSH_HOME/stat-show-float/prices.json',
      }))
      const [hostReady, setHostReady] = React.useState(false)
      const [hostWarning, setHostWarning] = React.useState(null)
      const [userEffects, setUserEffects] = React.useState([])
      const [effectsLoaded, setEffectsLoaded] = React.useState(false)
      const [effectWarnings, setEffectWarnings] = React.useState([])
      const [effectId, setEffectId] = React.useState(() => readStored(STORAGE.effect) ?? 'orbit')
      const [collapsed, setCollapsed] = React.useState(() => readStored(STORAGE.collapsed) === '1')
      const [position, setPosition] = React.useState(() => {
        const raw = readStored(STORAGE.position)
        if (raw === null) return null
        try {
          const parsed = JSON.parse(raw)
          if (Number.isFinite(parsed?.left) && Number.isFinite(parsed?.top)) {
            return { left: parsed.left, top: parsed.top }
          }
        } catch {
          // Ignore an unreadable position.
        }
        return null
      })
      const [view, setView] = React.useState('brief')
      const [size, setSize] = React.useState(() => {
        const raw = readStored(STORAGE.size)
        if (raw !== null) {
          try {
            const parsed = JSON.parse(raw)
            if (Number.isFinite(parsed?.width) && parsed.width >= SIZE.minWidth) {
              return {
                width: parsed.width,
                height: Number.isFinite(parsed?.height) && parsed.height >= SIZE.briefMinHeight
                  ? parsed.height
                  : SIZE.defaultBriefHeight,
              }
            }
          } catch {
            // Ignore an unreadable size.
          }
        }
        return { width: SIZE.defaultWidth, height: SIZE.defaultBriefHeight }
      })
      const [now, setNow] = React.useState(() => Date.now())
      const [liveSample, setLiveSample] = React.useState(null)
      const [subagentUsage, setSubagentUsage] = React.useState(null)
      const [detailOpen, setDetailOpen] = React.useState(false)
      const [draftPrices, setDraftPrices] = React.useState({})
      const [newModel, setNewModel] = React.useState('')
      const [priceStatus, setPriceStatus] = React.useState(null)
      const [hideWarnings, setHideWarnings] = React.useState([])
      const [effectError, setEffectError] = React.useState(null)
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const layerRef = React.useRef(null)
      const dragRef = React.useRef(null)
      const resizeRef = React.useRef(null)
      const pillDragRef = React.useRef(null)
      const pillMovedRef = React.useRef(false)
      const liveTokensRef = React.useRef(-1)
      const streamStartRef = React.useRef(null)
      liveTokensRef.current = liveTokensRaw
      const streaming = liveTokensRaw >= 0

      const turnUsage = tokenUsageRaw?.totals ?? tokenUsageRaw
      const sessionStats = sessionStatsRaw?.totals ?? sessionStatsRaw
      const context = React.useMemo(() => contextOccupancy(pressure), [pressure])

      const pricedTurns = React.useMemo(() => {
        const turns = Array.isArray(projected?.turns) ? projected.turns : []
        return turns
          .filter((turn) => Array.isArray(turn?.buckets)
            && (turn.buckets.length > 0 || turn.endTime != null || turn.startTime != null))
          .map((turn) => priceTurn(turn, priceDoc))
      }, [projected, priceDoc])

      const latestCompleted = React.useMemo(() => {
        for (let index = pricedTurns.length - 1; index >= 0; index -= 1) {
          if (pricedTurns[index].endTime != null) return pricedTurns[index]
        }
        return null
      }, [pricedTurns])

      const displayTurn = React.useMemo(() => {
        if (pricedTurns.length > 0) return pricedTurns[pricedTurns.length - 1]
        return latestCompleted
      }, [pricedTurns, latestCompleted])

      const turnBoundaryOpen = turnBoundary === undefined || turnBoundary === null
        ? null
        : typeof turnBoundary.openTurnStartSeq === 'number'
      const inProgress = turnBoundaryOpen === null
        ? latestTurnChatState === 'open' || (latestTurnChatState === 'unknown' && streaming)
        : turnBoundaryOpen
      const parentSessionId = typeof projected?.sessionId === 'string' ? projected.sessionId : null
      React.useEffect(() => {
        setSubagentUsage(null)
      }, [parentSessionId])
      React.useEffect(() => {
        if (parentSessionId === null || parentSessionId === '') return undefined
        let cancelled = false
        const load = async () => {
          try {
            const response = await fetch(`/plugin/stat-show-float/subagents?session=${encodeURIComponent(parentSessionId)}`, {
              cache: 'no-store',
            })
            if (!response.ok) return
            const data = await response.json()
            if (!cancelled) setSubagentUsage(data)
          } catch {
            // A missing route or a transient read failure leaves the parent-only stats intact.
          }
        }
        load()
        const timer = window.setInterval(load, inProgress ? 2000 : 15000)
        return () => {
          cancelled = true
          window.clearInterval(timer)
        }
      }, [parentSessionId, inProgress])
      const displayingPrevious = inProgress && displayTurn !== null && displayTurn.turn < latestTurnNumber
      const activeEffect = inProgress ? effectId : 'none'

      const session = React.useMemo(() => {
        const buckets = Array.isArray(projected?.totals) ? projected.totals : []
        const models = groupModels(buckets, priceDoc)
        let cost = 0
        let costKnown = buckets.length > 0
        let input = 0
        let cacheRead = 0
        let cacheWrite = 0
        let output = 0
        for (const bucket of buckets) {
          const price = priceFor(bucket.model, priceDoc)
          const bucketCost = costOf(bucket, price, priceDoc.offPeakFactor)
          if (bucketCost === null) costKnown = false
          else cost += bucketCost
          input += bucket.input
          cacheRead += bucket.cacheRead
          cacheWrite += bucket.cacheWrite
          output += bucket.output
        }
        const usage = turnUsage
        const known = usage !== undefined && usage !== null
        const totalInput = known ? (usage.uncachedInputTokens ?? 0) : input
        const totalCacheRead = known ? (usage.cacheReadTokens ?? 0) : cacheRead
        const totalCacheWrite = known ? (usage.cacheWriteTokens ?? 0) : cacheWrite
        const totalOutput = known ? (usage.outputTokens ?? 0) : output
        const prompt = totalInput + totalCacheRead + totalCacheWrite
        const turns = sessionStats?.turns ?? null
        const steps = sessionStats?.steps ?? null
        const total = totalInput + totalCacheRead + totalCacheWrite + totalOutput
        const llmMs = sessionStats?.llmMs ?? null
        const toolMs = sessionStats?.toolMs ?? null
        const decodeMs = sessionStats?.decodeMs ?? null
        const decodeTokens = sessionStats?.decodeTokens ?? null
        return {
          turns,
          steps,
          llmMs,
          toolMs,
          ttftMs: sessionStats?.ttftMs ?? null,
          ttftSteps: sessionStats?.ttftSteps ?? null,
          input: totalInput,
          cacheRead: totalCacheRead,
          cacheWrite: totalCacheWrite,
          output: totalOutput,
          total,
          cacheHit: prompt === 0 ? null : (totalCacheRead / prompt) * 100,
          cost,
          costKnown,
          models,
          avgTokensPerTurn: turns !== null && turns > 0 ? total / turns : null,
          totalTimeMs: llmMs !== null || toolMs !== null ? (llmMs ?? 0) + (toolMs ?? 0) : null,
          speed: decodeMs !== null && decodeMs > 0 && decodeTokens !== null ? decodeTokens / (decodeMs / 1000) : null,
          context,
          breakdown: breakdown === undefined || breakdown === null ? null : {
            system: breakdown.systemTokens ?? 0,
            tools: breakdown.toolsTokens ?? 0,
            messages: breakdown.messageTokens ?? 0,
          },
        }
      }, [projected, priceDoc, turnUsage, sessionStats, context, breakdown])

      const subagentTurns = React.useMemo(() => {
        const turns = Array.isArray(subagentUsage?.turns) ? subagentUsage.turns : []
        return turns.map((turn) => priceTurn(turn, priceDoc))
      }, [subagentUsage, priceDoc])
      const subagentSessionCount = Array.isArray(subagentUsage?.sessions) ? subagentUsage.sessions.length : 0
      const subagentAggregate = React.useMemo(() => {
        const buckets = []
        let tokens = 0
        let decodeMs = 0
        let decodeTokens = 0
        let cost = 0
        let costKnown = subagentTurns.length > 0
        for (const turn of subagentTurns) {
          tokens += turn.tokens
          decodeMs += turn.decodeMs
          decodeTokens += turn.decodeTokens
          if (turn.costKnown) cost += turn.cost
          else costKnown = false
          for (const bucket of turn.buckets) buckets.push(bucket)
        }
        return {
          turns: subagentTurns,
          buckets,
          tokens,
          decodeMs,
          decodeTokens,
          cost,
          costKnown,
          models: groupModels(buckets, priceDoc),
        }
      }, [subagentTurns, priceDoc])
      const combinedSession = React.useMemo(() => {
        if (subagentTurns.length === 0) return session
        return {
          ...session,
          total: session.total + subagentAggregate.tokens,
          cost: session.cost + subagentAggregate.cost,
          costKnown: session.costKnown && subagentAggregate.costKnown,
          models: mergeModelEntries(session.models, subagentAggregate.models),
        }
      }, [session, subagentTurns, subagentAggregate])
      const displayChildTurns = React.useMemo(() => {
        if (displayTurn === null || subagentTurns.length === 0) return []
        const start = displayTurn.startTime
        const end = displayTurn.endTime ?? now
        return subagentTurns.filter((turn) => {
          if (typeof turn.startTime !== 'number') return false
          if (start !== null && turn.startTime < start) return false
          if (end !== null && turn.startTime > end) return false
          return true
        })
      }, [displayTurn, subagentTurns, now])
      const displayChildDecodeMs = displayChildTurns.reduce((sum, turn) => sum + turn.decodeMs, 0)
      const displayChildDecodeTokens = displayChildTurns.reduce((sum, turn) => sum + turn.decodeTokens, 0)
      const displayChildCost = displayChildTurns.reduce((sum, turn) => sum + (turn.costKnown ? turn.cost : 0), 0)
      const displayChildCostKnown = displayChildTurns.every((turn) => turn.costKnown)
      const displayChildBuckets = displayChildTurns.flatMap((turn) => turn.buckets)
      const combinedTurnDecodeMs = (displayTurn?.decodeMs ?? 0) + displayChildDecodeMs
      const combinedTurnDecodeTokens = (displayTurn?.decodeTokens ?? 0) + displayChildDecodeTokens
      const combinedTurnSpeed = displayTurn === null
        ? null
        : combinedTurnDecodeMs > 0
          ? combinedTurnDecodeTokens / (combinedTurnDecodeMs / 1000)
          : displayTurn.speed
      const combinedTurnCost = (displayTurn?.cost ?? 0) + displayChildCost
      const combinedTurnCostKnown = displayTurn === null ? true : displayTurn.costKnown && displayChildCostKnown
      const combinedTurnModels = displayTurn === null
        ? []
        : mergeModelEntries(displayTurn.models, groupModels(displayChildBuckets, priceDoc))
      const parentDecodeMs = typeof sessionStats?.decodeMs === 'number' ? sessionStats.decodeMs : 0
      const parentDecodeTokens = typeof sessionStats?.decodeTokens === 'number' ? sessionStats.decodeTokens : 0
      const combinedSessionDecodeMs = parentDecodeMs + subagentAggregate.decodeMs
      const combinedSessionSpeed = combinedSessionDecodeMs > 0
        ? (parentDecodeTokens + subagentAggregate.decodeTokens) / (combinedSessionDecodeMs / 1000)
        : session.speed

      const selectedModel = modelSelection?.next?.model ?? modelSelection?.lastUsed?.model ?? null
      const liveTokens = streaming && liveSample !== null ? liveSample.tokens : null
      const liveElapsedMs = streamStartRef.current !== null && liveSample !== null
        ? Math.max(0, liveSample.at - streamStartRef.current)
        : 0
      const liveSpeed = liveTokens !== null && liveTokens > 0 && liveElapsedMs >= 400
        ? liveTokens / (liveElapsedMs / 1000)
        : null
      const liveCombinedSpeed = liveSpeed !== null
        ? (liveTokens + displayChildDecodeTokens) / (((liveElapsedMs + displayChildDecodeMs) / 1000))
        : null
      const livePrice = priceFor(selectedModel, priceDoc)
      const liveCost = liveTokens !== null && liveTokens > 0 && livePrice !== null
        ? (liveTokens * livePrice.output * (isPeakNow() ? 1 : (priceDoc?.offPeakFactor ?? 0.5))) / 1e6
        : null
      const liveActive = liveTokens !== null && liveTokens > 0
      const displayTotal = combinedSession.total + (liveActive ? liveTokens : 0)
      const displayCost = combinedSession.cost + (liveActive && liveCost !== null ? liveCost : 0)
      const briefSpeedText = liveCombinedSpeed !== null
        ? formatSpeed(liveCombinedSpeed)
        : formatSpeed(combinedTurnSpeed)
      const briefTokenText = liveActive ? formatCompactTokens(displayTotal) : formatCompactTokens(combinedSession.total)
      const briefCostText = liveActive && liveCost !== null
        ? costText(displayCost, combinedSession.costKnown)
        : costText(combinedSession.cost, combinedSession.costKnown)

      const effectList = React.useMemo(() => {
        const merged = [...BUILTIN_EFFECTS]
        for (const effect of userEffects) {
          const index = merged.findIndex((entry) => entry.id === effect.id)
          if (index === -1) merged.push(effect)
          else merged[index] = { ...merged[index], ...effect }
        }
        return merged
      }, [userEffects])

      React.useEffect(() => {
        let alive = true
        fetch(PRICES_URL, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : null))
          .then((documentData) => {
            if (!alive) return
            if (documentData === null || typeof documentData !== 'object') {
              setHostWarning('prices-unavailable')
              return
            }
            setPriceDoc((current) => ({ ...current, ...documentData }))
            setHostReady(true)
            setHostWarning(null)
          })
          .catch(() => {
            if (alive) setHostWarning('prices-unavailable')
          })
        return () => {
          alive = false
        }
      }, [])

      React.useEffect(() => {
        let alive = true
        fetch(EFFECTS_URL, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : null))
          .then((documentData) => {
            if (!alive) return
            if (documentData === null || typeof documentData !== 'object') {
              setEffectsLoaded(true)
              return
            }
            setUserEffects(Array.isArray(documentData.effects) ? documentData.effects : [])
            setEffectWarnings(Array.isArray(documentData.warnings) ? documentData.warnings : [])
            setEffectsLoaded(true)
          })
          .catch(() => {
            if (alive) setEffectsLoaded(true)
          })
        return () => {
          alive = false
        }
      }, [])

      React.useEffect(() => {
        if (!effectsLoaded) return
        if (effectId !== '' && !effectList.some((effect) => effect.id === effectId)) setEffectId('orbit')
      }, [effectsLoaded, effectId, effectList])

      React.useEffect(() => {
        writeStored(STORAGE.effect, effectId)
        writeStored(STORAGE.collapsed, collapsed ? '1' : '0')
      }, [effectId, collapsed])

      React.useEffect(() => {
        writeStored(STORAGE.size, JSON.stringify(size))
      }, [size])

      React.useEffect(() => {
        if (!inProgress) return undefined
        setNow(Date.now())
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
      }, [inProgress])

      React.useEffect(() => {
        if (!streaming) {
          streamStartRef.current = null
          setLiveSample(null)
          return undefined
        }
        const tick = () => {
          const tokens = Math.max(0, liveTokensRef.current)
          if (tokens > 0 && streamStartRef.current === null) streamStartRef.current = Date.now()
          setLiveSample({ tokens, at: Date.now() })
        }
        tick()
        const timer = window.setInterval(tick, 800)
        return () => window.clearInterval(timer)
      }, [streaming])

      React.useEffect(() => {
        const timer = window.setTimeout(() => {
          const next = probeHidden()
          setHideWarnings((current) => (current.join('|') === next.join('|') ? current : next))
        }, 900)
        return () => window.clearTimeout(timer)
      }, [])

      React.useEffect(() => {
        const root = rootRef.current
        if (root !== null) root.setAttribute('data-effect', activeEffect)
        if (activeEffect === 'none') return undefined
        let cleanup = null
        const layer = layerRef.current
        const userEffect = userEffects.find((effect) => effect.id === activeEffect)
        const link = document.createElement('link')
        if (userEffect?.css !== undefined) {
          link.rel = 'stylesheet'
          link.href = userEffect.css
          link.dataset.statShowFloatEffect = 'css'
          link.onerror = () => setEffectError('effect-css')
          document.head.append(link)
        }
        const script = document.createElement('script')
        let scriptAdded = false
        if (userEffect?.js !== undefined) {
          script.async = true
          script.src = userEffect.js
          script.dataset.statShowFloatEffect = 'js'
          script.onerror = () => setEffectError('effect-js')
          script.onload = () => {
            if (layer === null || !layer.isConnected) return
            const definition = window.__DSH_USAGE_FLOAT_EFFECTS__?.[activeEffect]
            if (definition === undefined || typeof definition.mount !== 'function') {
              setEffectError('effect-mount')
              return
            }
            try {
              const result = definition.mount(layer, {
                root: panelRef.current ?? layer?.parentElement ?? null,
                layer,
                getData: () => service.current(),
                reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
              })
              cleanup = typeof result === 'function' ? result : null
            } catch {
              setEffectError('effect-mount')
            }
          }
          document.head.append(script)
          scriptAdded = true
        }
        return () => {
          if (cleanup !== null) {
            try {
              cleanup()
            } catch {
              // Ignore an effect's own teardown failure.
            }
          }
          link.remove()
          if (scriptAdded) script.remove()
        }
      }, [activeEffect, userEffects, collapsed])

      React.useEffect(() => {
        writeStored(STORAGE.position, position === null ? null : JSON.stringify(position))
      }, [position])

      React.useEffect(() => {
        const onResize = () => {
          setPosition((current) => {
            if (current === null) return current
            const rect = panelRef.current?.getBoundingClientRect()
            if (rect === undefined) return current
            const left = clamp(current.left, 8, Math.max(8, window.innerWidth - rect.width - 8))
            const top = clamp(current.top, 8, Math.max(8, window.innerHeight - 48))
            return left === current.left && top === current.top ? current : { left, top }
          })
          setSize((current) => {
            const minHeight = detailOpen ? SIZE.detailMinHeight : SIZE.briefMinHeight
            const width = clamp(current.width, SIZE.minWidth, Math.max(SIZE.minWidth, window.innerWidth - 16))
            const height = current.height === null
              ? null
              : clamp(current.height, minHeight, Math.max(minHeight, window.innerHeight - 16))
            return width === current.width && height === current.height ? current : { width, height }
          })
        }
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [detailOpen])

      React.useEffect(() => {
        const card = panelRef.current
        if (card === null || typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(() => {
          const rect = card.getBoundingClientRect()
          setPosition((current) => {
            if (current === null) return current
            const left = clamp(current.left, 8, Math.max(8, window.innerWidth - rect.width - 8))
            const top = clamp(current.top, 8, Math.max(8, window.innerHeight - rect.height - 8))
            return left === current.left && top === current.top ? current : { left, top }
          })
        })
        observer.observe(card)
        return () => observer.disconnect()
      }, [collapsed])

      React.useEffect(() => service.__bindEffect((id) => {
        if (typeof id === 'string' && id !== '') setEffectId(id)
      }), [])

      React.useEffect(() => {
        service.__publish({
          version: 2,
          sessionId: projected?.sessionId ?? null,
          inProgress,
          displayTurn: displayTurn ?? null,
          turns: pricedTurns,
          session,
          combinedSession,
          subagents: subagentSessionCount > 0 ? {
            count: subagentSessionCount,
            tokens: subagentAggregate.tokens,
            cost: subagentAggregate.cost,
            costKnown: subagentAggregate.costKnown,
            decodeMs: subagentAggregate.decodeMs,
            decodeTokens: subagentAggregate.decodeTokens,
          } : null,
          live: liveActive ? {
            tokens: liveTokens,
            speed: liveSpeed,
            cost: liveCost,
            active: true,
            at: liveSample === null ? null : liveSample.at,
          } : null,
          prices: priceDoc,
          effects: effectList,
          effect: effectId,
          warnings: [...hideWarnings, ...effectWarnings, ...(hostWarning === null ? [] : [hostWarning])],
        })
      }, [projected, inProgress, displayTurn, pricedTurns, session, combinedSession, subagentSessionCount, subagentAggregate, liveActive, liveTokens, liveSpeed, liveCost, liveSample, priceDoc, effectList, effectId, hideWarnings, effectWarnings, hostWarning])

      const startPriceDraft = () => {
        const source = priceDoc?.models ?? BUILTIN_PRICES
        const draft = {}
        for (const [id, row] of Object.entries(source)) {
          draft[id] = {
            cacheHit: String(row.cacheHit),
            cacheMiss: String(row.cacheMiss),
            output: String(row.output),
          }
        }
        setDraftPrices(draft)
        setPriceStatus(null)
      }

      const openSettings = () => {
        if (view === 'settings') {
          setView('brief')
          return
        }
        startPriceDraft()
        setView('settings')
      }

      const savePrices = async (models, factor) => {
        setPriceStatus('saving')
        try {
          const response = await fetch(PRICES_URL, {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ models, offPeakFactor: factor }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload === null) {
            setPriceStatus('failed')
            return
          }
          setPriceDoc((current) => ({ ...current, ...payload }))
          setHostReady(true)
          setPriceStatus('saved')
        } catch {
          setPriceStatus('failed')
        }
      }

      const submitPrices = () => {
        const models = {}
        for (const [id, row] of Object.entries(draftPrices)) {
          const cacheHit = Number(row.cacheHit)
          const cacheMiss = Number(row.cacheMiss)
          const output = Number(row.output)
          if (![cacheHit, cacheMiss, output].every((value) => Number.isFinite(value) && value >= 0)) {
            setPriceStatus('invalid')
            return
          }
          models[id] = { cacheHit, cacheMiss, output }
        }
        void savePrices(models, priceDoc?.offPeakFactor ?? 0.5)
      }

      const resetPrices = () => {
        void savePrices({}, 0.5)
        setDraftPrices({})
      }

      const addModel = () => {
        const id = newModel.trim()
        if (id === '') return
        setDraftPrices((current) => ({ ...current, [id]: { cacheHit: '0', cacheMiss: '0', output: '0' } }))
        setNewModel('')
      }

      const onHeadPointerDown = (event) => {
        if (event.button !== 0) return
        if (event.target instanceof Element && event.target.closest('button, input, textarea, select') !== null) return
        const rect = panelRef.current?.getBoundingClientRect()
        if (rect === undefined) return
        dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top }
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }

      const onHeadPointerMove = (event) => {
        if (dragRef.current === null) return
        const rect = panelRef.current?.getBoundingClientRect()
        const width = rect?.width ?? 320
        setPosition({
          left: clamp(event.clientX - dragRef.current.dx, 8, Math.max(8, window.innerWidth - width - 8)),
          top: clamp(event.clientY - dragRef.current.dy, 8, Math.max(8, window.innerHeight - 48)),
        })
      }

      const onHeadPointerUp = (event) => {
        if (dragRef.current === null) return
        dragRef.current = null
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }

      const toggleCollapsed = () => setCollapsed((current) => !current)

      const onPillPointerDown = (event) => {
        if (event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        pillMovedRef.current = false
        pillDragRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          left: rect.width > 0 ? rect.left : (position?.left ?? 24),
          top: rect.height > 0 ? rect.top : (position?.top ?? 96),
          width: rect.width > 0 ? rect.width : 148,
          moved: false,
        }
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }

      const onPillPointerMove = (event) => {
        const drag = pillDragRef.current
        if (drag === null) return
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return
        drag.moved = true
        setPosition({
          left: clamp(drag.left + dx, 8, Math.max(8, window.innerWidth - drag.width - 8)),
          top: clamp(drag.top + dy, 8, Math.max(8, window.innerHeight - 40)),
        })
      }

      const onPillPointerUp = (event) => {
        const drag = pillDragRef.current
        if (drag === null) return
        pillDragRef.current = null
        if (drag.moved) pillMovedRef.current = true
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }

      const onPillClick = () => {
        if (pillMovedRef.current) {
          pillMovedRef.current = false
          return
        }
        toggleCollapsed()
      }

      const onResizePointerDown = (event, corner) => {
        if (event.button !== 0) return
        const rect = panelRef.current?.getBoundingClientRect()
        if (rect === undefined) return
        const left = rect.width > 0 ? rect.left : (position?.left ?? 24)
        const top = rect.height > 0 ? rect.top : (position?.top ?? 96)
        const width = rect.width > 0 ? rect.width : size.width
        const height = rect.height > 0 ? rect.height : (size.height ?? 320)
        if (position === null) setPosition({ left, top })
        resizeRef.current = {
          corner,
          startX: event.clientX,
          startY: event.clientY,
          left,
          top,
          width,
          height,
        }
        event.currentTarget.setPointerCapture?.(event.pointerId)
        event.stopPropagation()
        event.preventDefault()
      }

      const onResizePointerMove = (event) => {
        const drag = resizeRef.current
        if (drag === null) return
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        const horizontal = drag.corner.endsWith('w') ? 'w' : 'e'
        const vertical = drag.corner.startsWith('n') ? 'n' : 's'
        const minHeight = detailOpen ? SIZE.detailMinHeight : SIZE.briefMinHeight
        let width = drag.width
        let height = drag.height
        let left = drag.left
        let top = drag.top
        if (horizontal === 'e') {
          width = clamp(drag.width + dx, SIZE.minWidth, Math.max(SIZE.minWidth, window.innerWidth - drag.left - 8))
        } else {
          const right = drag.left + drag.width
          width = clamp(drag.width - dx, SIZE.minWidth, Math.max(SIZE.minWidth, right - 8))
          left = right - width
        }
        if (vertical === 's') {
          height = clamp(drag.height + dy, minHeight, Math.max(minHeight, window.innerHeight - drag.top - 8))
        } else {
          const bottom = drag.top + drag.height
          height = clamp(drag.height - dy, minHeight, Math.max(minHeight, bottom - 8))
          top = bottom - height
        }
        setSize({ width, height })
        setPosition((current) => (current !== null && current.left === left && current.top === top
          ? current
          : { left, top }))
      }

      const onResizePointerUp = (event) => {
        if (resizeRef.current === null) return
        resizeRef.current = null
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }

      const resetSize = () => setSize({
        width: SIZE.defaultWidth,
        height: null,
      })

      const toggleDetail = () => {
        if (detailOpen) {
          setDetailOpen(false)
          setSize({ width: SIZE.defaultWidth, height: SIZE.defaultBriefHeight })
        } else {
          const rect = panelRef.current?.getBoundingClientRect()
          if (rect !== undefined) setPosition({ left: rect.left, top: rect.top })
          setDetailOpen(true)
          setSize((current) => ({ width: Math.max(current.width, SIZE.defaultWidth), height: null }))
        }
      }

      const rootStyle = position === null
        ? { right: '24px', bottom: '96px' }
        : { left: `${position.left}px`, top: `${position.top}px` }
      const cardStyle = {
        width: `${size.width}px`,
        minWidth: `${SIZE.minWidth}px`,
        ...(size.height === null ? {} : { height: `${size.height}px` }),
      }

      const warnings = []
      if (hideWarnings.length > 0) warnings.push(t('window.hiddenWarn', { selectors: hideWarnings.join(', ') }))
      if (effectError !== null) warnings.push(t('window.effectFailed'))
      if (hostWarning !== null) warnings.push(t('window.pricesUnavailable'))

      if (collapsed) {
        return ReactDOM.createPortal(
          h('div', { ref: rootRef, className: 'ufw-root', style: rootStyle, 'data-stat-show-float': 'true', 'data-effect': activeEffect, 'data-idle': inProgress ? undefined : 'true' },
            h('button', {
              type: 'button',
              className: 'ufw-collapsed',
              'aria-label': t('window.collapsedAria', {
                cost: briefCostText,
                percent: context === null ? '—' : `${context.percent}%`,
              }),
              title: t('window.pillHint'),
              onClick: onPillClick,
              onPointerDown: onPillPointerDown,
              onPointerMove: onPillPointerMove,
              onPointerUp: onPillPointerUp,
              onPointerCancel: onPillPointerUp,
            }, [
              h('span', { key: 'effect', className: 'ufw-effect', 'aria-hidden': 'true', ref: layerRef }),
              activeEffect === 'flow' ? h('span', { key: 'flow', className: 'ufw-flow', 'aria-hidden': 'true' }) : null,
              h('span', { key: 'cost', className: 'ufw-collapsed-seg' }, [
                h('span', { key: 'label', className: 'ufw-collapsed-label' }, t('window.cost')),
                h('span', { key: 'value', className: 'ufw-collapsed-cost' }, h(SlideValue, { text: briefCostText })),
              ]),
              h('span', { key: 'context', className: 'ufw-collapsed-seg' }, [
                h('span', { key: 'label', className: 'ufw-collapsed-label' }, t('window.context')),
                h('span', { key: 'percent', className: 'ufw-collapsed-percent' },
                  h(SlideValue, { text: context === null ? '—' : `${context.percent}%` })),
                h(ContextRing, { key: 'ring', context, size: 16 }),
              ]),
            ]),
          ),
          document.body,
        )
      }

      const ring = context === null ? null : h(ContextRing, { key: 'ring', context, size: 14 })

      const turnLabel = displayTurn === null
        ? (projected === undefined ? t('window.waiting') : t('window.noTurn'))
        : t('window.turnShort', { turn: displayTurn.turn })
      const speedNote = displayTurn === null ? undefined : (displayingPrevious ? t('window.previous') : t('window.thisTurn'))

      const brief = h('div', { className: 'ufw-brief', key: 'brief' }, [
        h(BriefRow, {
          key: 'context',
          label: t('window.context'),
          value: context === null ? '—' : `${context.percent}%`,
          ring,
          title: context === null ? undefined : t('window.usedOf', {
            used: formatCompactTokens(context.used),
            window: formatCompactTokens(context.window),
          }),
        }),
        h(BriefRow, {
          key: 'speed',
          label: t('window.speed'),
          value: briefSpeedText,
          note: speedNote,
        }),
        h(BriefRow, {
          key: 'tokens',
          label: t('window.tokens'),
          value: briefTokenText,
          title: formatExactTokens(displayTotal),
        }),
        h(BriefRow, {
          key: 'cost',
          label: t('window.cost'),
          value: briefCostText,
          title: session.costKnown ? undefined : t('window.partialCost'),
        }),
      ])

      const turnDuration = displayTurn === null
        ? null
        : displayTurn.durationMs ?? (
          displayTurn.startTime !== null && displayTurn.endTime === null
            ? Math.max(0, now - displayTurn.startTime)
            : null
        )

      const turnCostValue = displayTurn === null
        ? '—'
        : liveActive && liveCost !== null
          ? costText(combinedTurnCost + liveCost, combinedTurnCostKnown)
          : costText(combinedTurnCost, combinedTurnCostKnown)
      const turnSpeedValue = liveCombinedSpeed !== null
        ? formatSpeed(liveCombinedSpeed)
        : formatSpeed(combinedTurnSpeed)

      const turnStatCells = displayTurn === null ? [] : [
        h(Stat, { key: 'cost', label: t('window.turnCost'), value: turnCostValue }),
        h(Stat, { key: 'time', label: t('window.turnTime'), value: formatDuration(turnDuration) }),
        h(Stat, { key: 'speed', label: t('window.turnSpeed'), value: turnSpeedValue }),
        h(Stat, { key: 'hit', label: t('window.cacheHit'), value: displayTurn.cacheHit === null ? '—' : formatPercent(displayTurn.cacheHit) }),
      ]

      const contextSection = h('div', { className: 'ufw-context', key: 'context' }, [
        h('div', { key: 'line', className: 'ufw-context-line' }, [
          h('span', { key: 'label' }, t('window.contextUsed')),
          h('span', { key: 'value' }, context === null
            ? '—'
            : t('window.usedOf', {
              used: formatCompactTokens(context.used),
              window: formatCompactTokens(context.window),
            })),
        ]),
        session.breakdown === null ? null : h('div', { key: 'stack', className: 'ufw-stack', 'aria-hidden': 'true' }, (() => {
          const total = session.breakdown.system + session.breakdown.tools + session.breakdown.messages
          if (total <= 0) return []
          return [
            h('span', { key: 'system', className: 'ufw-stack-seg', 'data-key': 'system', style: { width: `${(session.breakdown.system / total) * 100}%` } }),
            h('span', { key: 'tools', className: 'ufw-stack-seg', 'data-key': 'tools', style: { width: `${(session.breakdown.tools / total) * 100}%` } }),
            h('span', { key: 'messages', className: 'ufw-stack-seg', 'data-key': 'messages', style: { width: `${(session.breakdown.messages / total) * 100}%` } }),
          ]
        })()),
        session.breakdown === null ? null : h('div', { key: 'segments', className: 'ufw-stats' }, [
          h(Stat, { key: 'system', label: t('window.system'), value: formatCompactTokens(session.breakdown.system) }),
          h(Stat, { key: 'tools', label: t('window.tools'), value: formatCompactTokens(session.breakdown.tools) }),
          h(Stat, { key: 'messages', label: t('window.messages'), value: formatCompactTokens(session.breakdown.messages) }),
          h(Stat, { key: 'percent', label: t('window.context'), value: context === null ? '—' : `${context.percent}%` }),
        ]),
      ])

      const detail = h('div', { className: 'ufw-detail', key: 'detail' }, [
        h('div', { className: 'ufw-section', key: 'turn' }, [
          h('div', { className: 'ufw-section-title', key: 'title' }, [
            h('span', { key: 'label' }, displayingPrevious ? t('window.previous') : t('window.thisTurn')),
            displayTurn === null ? null : h('span', { key: 'turn', className: 'ufw-note' }, turnLabel),
            displayingPrevious || inProgress ? h('span', { key: 'status', className: 'ufw-note' }, t('window.inProgress')) : null,
          ]),
          displayTurn === null
            ? h('div', { className: 'ufw-empty', key: 'empty' }, t('window.noTurn'))
            : h('div', { key: 'body' }, [
              h('div', { key: 'stats', className: 'ufw-stats' }, turnStatCells),
              ...combinedTurnModels.map((model, index) => h(ModelRow, {
                key: `turn-${model.provider}-${model.model}-${index}`,
                entry: model,
              })),
            ]),
        ]),
        h('div', { className: 'ufw-section', key: 'session' }, [
          h('div', { className: 'ufw-section-title', key: 'title' }, [
            h('span', { key: 'label' }, t('window.sessionTotal')),
            subagentSessionCount > 0
              ? h('span', { key: 'subagents', className: 'ufw-note' }, t('window.withSubagents', { count: subagentSessionCount }))
              : null,
            h('span', { key: 'cost', className: 'ufw-note', title: combinedSession.costKnown ? undefined : t('window.partialCost') }, briefCostText),
          ]),
          h('div', { key: 'stats', className: 'ufw-stats' }, [
            h(Stat, {
              key: 'turns',
              label: t('window.turns'),
              value: session.turns === null ? '—' : t('window.turnStepValue', { turns: session.turns, steps: session.steps ?? '—' }),
            }),
            h(Stat, {
              key: 'avg',
              label: t('window.avgTokens'),
              value: session.turns === null || session.turns === 0 ? '—' : formatCompactTokens(combinedSession.total / session.turns),
            }),
            h(Stat, { key: 'time', label: t('window.totalTime'), value: formatDuration(session.totalTimeMs) }),
            h(Stat, { key: 'hit', label: t('window.cacheHit'), value: session.cacheHit === null ? '—' : formatPercent(session.cacheHit) }),
            h(Stat, {
              key: 'tokens',
              label: t('window.tokens'),
              value: liveActive ? formatCompactTokens(displayTotal) : formatCompactTokens(combinedSession.total),
              title: formatExactTokens(displayTotal),
            }),
            h(Stat, { key: 'llm', label: t('window.llmTime'), value: formatDuration(session.llmMs) }),
            h(Stat, { key: 'tool', label: t('window.toolTime'), value: formatDuration(session.toolMs) }),
            h(Stat, { key: 'speed', label: t('window.sessionSpeed'), value: formatSpeed(combinedSessionSpeed) }),
          ]),
          combinedSession.models.length === 0
            ? null
            : h('div', { key: 'models' }, combinedSession.models.map((model, index) => h(ModelRow, {
              key: `session-${model.provider}-${model.model}-${index}`,
              entry: model,
            }))),
          contextSection,
        ]),
      ])

      const settings = h('div', { className: 'ufw-settings', key: 'settings' }, [
        h('div', { className: 'ufw-section', key: 'effect' }, [
          h('div', { className: 'ufw-section-title', key: 'title' }, t('window.effect')),
          h('div', { className: 'ufw-effect-grid', key: 'grid' }, effectList.map((effect) => h('button', {
            key: effect.id,
            type: 'button',
            className: 'ufw-effect-btn',
            'data-active': effect.id === effectId ? 'true' : undefined,
            onClick: () => {
              setEffectError(null)
              setEffectId(effect.id)
            },
          }, LANG === 'zh' ? (effect.label?.zh ?? effect.id) : (effect.label?.en ?? effect.id)))),
        ]),
        h('div', { className: 'ufw-section', key: 'prices' }, [
          h('div', { className: 'ufw-section-title', key: 'title' }, t('window.priceTable')),
          h('div', { className: 'ufw-status', key: 'hint' }, t('window.priceHint', { factor: priceDoc?.offPeakFactor ?? 0.5 })),
          h('div', { className: 'ufw-status', key: 'path' }, t('window.pricePath', { path: priceDoc?.path ?? '' })),
          h('div', { className: 'ufw-price-row', key: 'head' }, [
            h('span', { key: 'm', className: 'ufw-status' }, t('window.modelId')),
            h('span', { key: 'hit', className: 'ufw-status' }, t('window.cacheRead')),
            h('span', { key: 'miss', className: 'ufw-status' }, t('window.input')),
            h('span', { key: 'out', className: 'ufw-status' }, t('window.output')),
          ]),
          Object.entries(draftPrices).sort(([left], [right]) => (left < right ? -1 : 1)).map(([id, row]) => h('div', { className: 'ufw-price-row', key: id }, [
            h('span', { key: 'id', className: 'ufw-price-model', title: id }, id),
            h('input', {
              key: 'hit', type: 'number', min: '0', step: '0.0001', value: row.cacheHit,
              'aria-label': `${id} ${t('window.cacheRead')}`,
              onChange: (event) => setDraftPrices((current) => ({ ...current, [id]: { ...current[id], cacheHit: event.target.value } })),
            }),
            h('input', {
              key: 'miss', type: 'number', min: '0', step: '0.0001', value: row.cacheMiss,
              'aria-label': `${id} ${t('window.input')}`,
              onChange: (event) => setDraftPrices((current) => ({ ...current, [id]: { ...current[id], cacheMiss: event.target.value } })),
            }),
            h('input', {
              key: 'out', type: 'number', min: '0', step: '0.0001', value: row.output,
              'aria-label': `${id} ${t('window.output')}`,
              onChange: (event) => setDraftPrices((current) => ({ ...current, [id]: { ...current[id], output: event.target.value } })),
            }),
          ])),
          h('div', { className: 'ufw-add', key: 'add' }, [
            h('input', {
              key: 'input', type: 'text', value: newModel, placeholder: t('window.modelId'),
              onChange: (event) => setNewModel(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') addModel()
              },
            }),
            h('button', { key: 'button', type: 'button', className: 'ufw-btn', onClick: addModel }, t('window.addModel')),
          ]),
          h('div', { className: 'ufw-actions', key: 'actions' }, [
            h('button', { key: 'save', type: 'button', className: 'ufw-btn', 'data-primary': 'true', onClick: submitPrices, disabled: priceStatus === 'saving' }, t('window.save')),
            h('button', { key: 'reset', type: 'button', className: 'ufw-btn', onClick: resetPrices, disabled: priceStatus === 'saving' }, t('window.reset')),
            h('button', { key: 'back', type: 'button', className: 'ufw-btn', onClick: () => setView('brief') }, t('window.back')),
          ]),
          priceStatus === null ? null : h('div', {
            key: 'status',
            className: 'ufw-status',
            'data-error': priceStatus === 'failed' || priceStatus === 'invalid' ? 'true' : undefined,
          }, priceStatus === 'saved' ? t('window.saved') : priceStatus === 'invalid' ? t('window.invalid') : priceStatus === 'failed' ? t('window.saveFailed') : ''),
        ]),
        h('div', { className: 'ufw-section', key: 'diagnostics' }, [
          h('div', { className: 'ufw-section-title', key: 'title' }, t('window.diagnostics')),
          h('div', { className: 'ufw-status', key: 'host' }, projected === undefined ? t('window.hostMissing') : t('window.hostReady')),
          projected !== undefined && projected?.version !== 2
            ? h('div', { className: 'ufw-warn', key: 'outdated' }, t('window.projectionOutdated'))
            : null,
          h('div', { className: 'ufw-status', key: 'prices' }, hostReady ? t('window.pricesReady') : t('window.pricesUnavailable')),
          h('div', {
            className: 'ufw-status',
            key: 'hidden',
            'data-error': hideWarnings.length > 0 ? 'true' : undefined,
          }, hideWarnings.length > 0 ? t('window.hiddenWarn', { selectors: hideWarnings.join(', ') }) : t('window.hiddenOk')),
          ...(warnings.length === 0 ? [] : warnings.map((warning, index) => h('div', { className: 'ufw-warn', key: `warn-${index}` }, warning))),
        ]),
      ])

      const headerLabel = view === 'settings'
        ? t('window.settings')
        : displayTurn === null ? t('window.title') : turnLabel

      return ReactDOM.createPortal(
        h('div', {
          ref: rootRef,
          className: 'ufw-root',
          style: rootStyle,
          'data-stat-show-float': 'true',
          'data-effect': activeEffect,
          'data-idle': inProgress ? undefined : 'true',
        }, [
          h('div', { className: 'ufw-card', ref: panelRef, key: 'card', style: cardStyle }, [
            h('div', { className: 'ufw-effect', ref: layerRef, key: 'effect', 'aria-hidden': 'true' }),
            activeEffect === 'flow' ? h('div', { className: 'ufw-flow', key: 'flow', 'aria-hidden': 'true' }) : null,
            h('div', { className: 'ufw-main', key: 'main' }, [
              h('div', {
                className: 'ufw-head',
                key: 'head',
                onPointerDown: onHeadPointerDown,
                onPointerMove: onHeadPointerMove,
                onPointerUp: onHeadPointerUp,
                onPointerCancel: onHeadPointerUp,
                title: t('window.dragHint'),
              }, [
                h('span', { key: 'dot', className: 'ufw-dot', 'data-live': inProgress ? 'true' : undefined }),
                h('span', { key: 'label', className: 'ufw-head-label' }, headerLabel),
                h('span', { key: 'meta', className: 'ufw-head-meta' }, view === 'settings' ? '' : (inProgress ? t('window.inProgress') : '')),
                h('span', { key: 'spacer', className: 'ufw-spacer' }),
                h('button', {
                  key: 'settings',
                  type: 'button',
                  className: 'ufw-icon',
                  'aria-label': t('window.settings'),
                  title: t('window.settings'),
                  onClick: openSettings,
                }, '⚙'),
                h('button', {
                  key: 'collapse',
                  type: 'button',
                  className: 'ufw-icon',
                  'aria-label': t('window.collapse'),
                  title: t('window.collapse'),
                  onClick: toggleCollapsed,
                }, '–'),
              ]),
              view === 'settings'
                ? settings
                : h('div', { key: 'brief-block' }, [
                  brief,
                  h('button', {
                    key: 'toggle',
                    type: 'button',
                    className: 'ufw-toggle',
                    'aria-expanded': detailOpen,
                    onClick: toggleDetail,
                  }, [
                    h('span', { key: 'label' }, detailOpen ? t('window.less') : t('window.detail')),
                    h(Chevron, { key: 'chevron', open: detailOpen }),
                  ]),
                  detailOpen ? detail : null,
                ]),
            ]),
            ...['nw', 'ne', 'sw', 'se'].map((corner) => h('div', {
              key: `resize-${corner}`,
              className: 'ufw-resize',
              'data-corner': corner,
              title: t('window.resize'),
              'aria-hidden': 'true',
              onPointerDown: (event) => onResizePointerDown(event, corner),
              onPointerMove: onResizePointerMove,
              onPointerUp: onResizePointerUp,
              onPointerCancel: onResizePointerUp,
              onDoubleClick: resetSize,
            })),
          ]),
        ]),
        document.body,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-plugin', 'stat-show-float')
          style.textContent = CSS
          document.head.append(style)
          return () => style.remove()
        }, 'stat-show-float: styles')

        ctx.provide('statShowFloat', service)

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'stat-show-float',
          order: 60,
        }, FloatingUsage))
      },
    }
  },
})
