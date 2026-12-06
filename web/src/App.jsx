import { useRef, useState } from 'react'
import './styles.css'

const labels = {
  sell: { title: 'Продади', note: 'Има вредност на пазарот', icon: 'tag' },
  give: { title: 'Подари', note: 'Некому ќе му биде корисно', icon: 'heart' },
  recycle: { title: 'Рециклирај', note: 'Најбезбедна следна станица', icon: 'recycle' },
  unknown: { title: 'Провери', note: 'Немаме доволно докази', icon: 'search' },
}

export default function App() {
  const input = useRef(null)
  const [result, setResult] = useState(null)
  const [question, setQuestion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [preview, setPreview] = useState(null)

  async function scan(file) {
    if (!file) return
    setPreview(URL.createObjectURL(file))
    setBusy(true)
    setError(null)
    setResult(null)
    setQuestion(null)
    try {
      const resized = await resizePhoto(file)
      const body = new FormData()
      body.append('photo', resized, file.name.replace(/\.[^.]+$/, '.jpg'))
      const response = await fetch('/api/scan', { method: 'POST', body })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'Фотографијата не се обработи.')
      data.question ? setQuestion(data) : setResult(data)
    } catch (caught) {
      setError(caught.message || 'Нема врска со серверот. Обиди се повторно.')
    } finally {
      setBusy(false)
    }
  }

  async function answer(value) {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: value, scan_id: question.scan_id || question.id }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'Одговорот не се испрати.')
      setQuestion(null)
      setResult(data)
    } catch (caught) {
      setError(caught.message || 'Нема врска со серверот. Обиди се повторно.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    if (preview) URL.revokeObjectURL(preview)
    setPreview(null)
    setQuestion(null)
    setResult(null)
    setError(null)
    if (input.current) input.current.value = ''
  }

  return (
    <div className="app-shell">
      <Header reset={reset} />
      <main>
        {!result && !question && !busy && (
          <Home input={input} preview={preview} onFile={scan} openPicker={() => input.current?.click()} />
        )}
        {busy && <Busy preview={preview} />}
        {error && !busy && <ErrorCard message={error} retry={() => input.current?.click()} reset={reset} />}
        {question && !busy && <Question data={question} preview={preview} answer={answer} />}
        {result && !busy && <Verdict data={result} preview={preview} reset={reset} />}
      </main>
      {!result && !question && !busy && <BottomBar openPicker={() => input.current?.click()} />}
    </div>
  )
}

function Header({ reset }) {
  return (
    <header className="topbar">
      <button className="brand" onClick={reset} aria-label="Vredi почетна">
        <span className="brand-mark"><Icon name="spark" size={18} /></span>
        <span>Vredi</span>
      </button>
      <button className="info-link" aria-label="Информации">Како работи?</button>
    </header>
  )
}

function Home({ input, preview, onFile, openPicker }) {
  return (
    <>
      <section className="hero">
        <p className="hero-kicker">Од подрум до следна шанса</p>
        <h1>Не го фрлај.<br /><span>Провери дали вреди.</span></h1>
        <p className="intro">Една фотографија е доволна за цена, препорака и следен чекор.</p>
      </section>

      <section className="scan-card" onClick={openPicker}>
        <div className="scan-copy">
          <span className="scan-icon"><Icon name="camera" size={26} /></span>
          <div><strong>Сликај предмет</strong><small>или избери фотографија</small></div>
        </div>
        <span className="arrow"><Icon name="arrow" /></span>
        <input ref={input} className="visually-hidden" type="file" accept="image/*"
          capture="environment" onChange={(event) => onFile(event.target.files?.[0])} />
      </section>

      <div className="evidence-line"><Icon name="check" size={16} /><span>Цената ја проверуваме со <strong>171 реален оглас</strong>.</span></div>

      <section className="section-block">
        <div className="section-heading"><h2>Од слика до одлука</h2><span>околу 30 секунди</span></div>
        <div className="steps">
          <Step number="1" title="Сликај" text="На дневна светлина, одблиску." />
          <Step number="2" title="Ние проверуваме" text="Предмет, состојба и слични огласи." />
          <Step number="3" title="Ти одлучуваш" text="Продади, подари или рециклирај." />
        </div>
      </section>

      <section className="closing-note">
        <span className="closing-icon"><Icon name="leaf" size={24} /></span>
        <p><small>Помалку отпад, повеќе вредност</small><strong>Секој предмет заслужува добар следен чекор.</strong></p>
      </section>
    </>
  )
}

function Step({ number, title, text }) {
  return <div className="step"><span>{number}</span><div><strong>{title}</strong><p>{text}</p></div></div>
}

function Busy({ preview }) {
  return (
    <section className="state-card centered">
      {preview && <img className="object-preview" src={preview} alt="Предмет за проверка" />}
      <span className="loader"><i /><i /><i /></span>
      <p className="eyebrow">Проверуваме</p>
      <h2>Бараме добри споредби</h2>
      <p className="muted">Го препознаваме предметот и ги проверуваме реалните огласи.</p>
    </section>
  )
}

function ErrorCard({ message, retry, reset }) {
  return (
    <section className="state-card centered">
      <span className="state-icon error-icon"><Icon name="alert" size={27} /></span>
      <p className="eyebrow">Нешто не успеа</p>
      <h2>Да пробаме повторно</h2>
      <p className="muted" role="alert">{message}</p>
      <button className="primary-button" onClick={retry}>Избери друга слика</button>
      <button className="text-button" onClick={reset}>Назад</button>
    </section>
  )
}

function Question({ data, preview, answer }) {
  const notices = data.notices || []
  const [detail, setDetail] = useState('')
  const answerOptions = data.answer_kind === 'subject'
    ? (data.subject_options || []).map(value => ({ label: value, value }))
    : data.answer_kind === 'identity'
      ? (data.suggestions || []).slice(0, 2).map(value => ({ label: value.label, value: value.value }))
      : ['Да', 'Не'].map(value => ({ label: value, value }))

  function submitDetail(event) {
    event.preventDefault()
    const value = detail.trim()
    if (value) answer(value)
  }

  return (
    <section className="question-page">
      <div className="question-context">
        {preview && <img src={preview} alt="Скениран предмет" />}
        <div><small>Го препознавме предметот</small><strong>{data.item?.model || data.item?.make || data.item?.category || 'Предмет за проверка'}</strong></div>
      </div>
      <p className="question-count">Едно кратко прашање</p>
      <h1>{data.question}</h1>
      <p className="question-note">Одговорот може да ја смени препораката и проценетата цена.</p>
      <Notices notices={notices} />
      <div className="answer-list">
        {answerOptions.map(option => (
          <button key={option.value} onClick={() => answer(option.value)}><span>{option.label}</span><Icon name="arrow" /></button>
        ))}
        {data.answer_kind === 'identity' && <button onClick={() => answer('Не знам')}><span>Не знам — продолжи без модел</span><Icon name="arrow" /></button>}
      </div>
      {data.answer_kind !== 'subject' && <form className="answer-detail" onSubmit={submitDetail}>
        <label htmlFor="answer-detail">Или напиши краток одговор</label>
        <div>
          <input id="answer-detail" value={detail} maxLength={500}
            onChange={(event) => setDetail(event.target.value)}
            placeholder="На пр. масивно дрво" />
          <button type="submit" disabled={!detail.trim()} aria-label="Испрати одговор">
            <Icon name="arrow" />
          </button>
        </div>
      </form>}
      <p className="privacy-note">Не го зачувуваме одговорот откако ќе ја затвориш страницата.</p>
    </section>
  )
}

function Verdict({ data, preview, reset }) {
  const outcome = data.recommended || data.outcome || data.verdict || 'unknown'
  const meta = labels[outcome] || labels.unknown
  const hasRecommendation = outcome !== 'unknown'
  const price = data.price || data.price_verdict || {}
  const marketplaceListings = Array.isArray(data.marketplace_listings) ? data.marketplace_listings : []
  const comparables = marketplaceListings.length ? marketplaceListings : data.comparables || price.comparables || []
  const destinations = data.destinations || (data.destination ? [data.destination] : [])
  const recycleOnly = outcome === 'recycle' && data.item?.resale_plausible === false
  const alternatives = recycleOnly
    ? []
    : ['sell', 'give', 'recycle'].filter((item) => !hasRecommendation || item !== outcome)
  const impact = impactSummary(data)
  const recommendationReason = data.reason
    || (outcome === 'sell' && formatPrice(price) ? price.reason : null)
    || meta.note

  return (
    <section className="verdict-page">
      <div className="result-header">
        {preview && <img src={preview} alt="Скениран предмет" />}
        <div><p className="eyebrow">Следни чекори</p><h1>{hasRecommendation ? meta.title : 'Избери опција'}</h1><p>{data.item?.model || data.item?.make || data.item?.category || 'Препознаен предмет'}</p></div>
      </div>

      {hasRecommendation && <article className={`recommendation recommendation-${outcome}`}>
        <span className="recommendation-icon"><Icon name={meta.icon} size={27} /></span>
        <div><span className="pill">Препорачано</span><h2>{meta.title}</h2><p>{recommendationReason}</p></div>
        {formatPrice(price) && <strong className="price">{formatPrice(price)}</strong>}
      </article>}

      {price.valuation && price.valuation.basis !== 'unavailable' && <section className="result-section">
        <p className="eyebrow">{{local_market: 'Процена од локални огласи', foreign_market: 'Процена од странски огласи',
          web_estimate: 'Груба AI процена со веб-извори', ai_only: 'Груба AI процена без пазарна потврда',
          unavailable: 'Нема доволно информации за цена'}[price.valuation.basis]}</p>
        <p>{price.valuation.confidence === 'low' ? 'Ниска' : 'Умерена'} сигурност. Ова не е гарантирана продажна цена.</p>
        {price.valuation.suggested_den != null && <p>Ориентациона цена: {Number(price.valuation.suggested_den).toLocaleString('mk-MK')} ден.</p>}
        {price.valuation.references?.length > 0 && <p>Веб-извори прочитани од AI, без независна потврда на цените:</p>}
        {(price.valuation.references || []).filter(ref => /^https?:\/\//.test(ref.url)).map(ref => <p key={ref.url}>
          <a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.product}</a> · {ref.country} · {ref.sale_type}
          {ref.used_for_estimate ? ' · вклучено во AI процената' : ' · само контекст'}
        </p>)}
      </section>}

      {destinations.length > 0 && <section className="result-section">
        <p className="eyebrow">Следна станица</p>
        {destinations.map((place) => <a className="destination" href={place.url || `tel:${place.phone}`} key={place.id || place.name}>
          <span><Icon name="pin" /></span><div><strong>{place.name}</strong><small>{place.address || place.phone || 'Проверена локација'}</small></div><Icon name="arrow" />
        </a>)}
      </section>}

      {data.listing && <section className="result-section">
        <p className="eyebrow">Подготвен текст за оглас</p>
        <pre className="listing-text">{data.listing}</pre>
      </section>}

      <section className="result-section">
        <div className="section-heading"><p className="eyebrow">Други можности</p></div>
        <div className="alternatives">{alternatives.map((item) => <div key={item}><span><Icon name={labels[item].icon} /></span><p><strong>{labels[item].title}</strong><small>{labels[item].note}</small></p></div>)}</div>
      </section>

      {comparables.length > 0 && <section className="result-section">
        <div className="section-heading"><p className="eyebrow">Огласи од пазарот</p><span>{comparables.length} резултати</span></div>
        <div className="comparables">{comparables.slice(0, 5).map((item, index) => (
          <ComparableRow item={item} key={item.url || index} />
        ))}</div>
      </section>}

      {impact && <a className="impact-result" href="/docs/impact-method.md"><Icon name="leaf" /><span><small>Потенцијално еколошко влијание</small><strong>{impact.value}</strong><em>{impact.label}</em></span><Icon name="arrow" /></a>}
      <button className="primary-button" onClick={reset}><Icon name="camera" size={19} /> Провери друг предмет</button>
    </section>
  )
}

function Notices({ notices }) {
  const visible = notices.filter((notice) => notice.error !== 'offline')
  if (!visible.length) return null
  return <div className="notices" role="status">{visible.map((notice) => (
    <p key={notice.error}><Icon name="info" size={17} />{notice.message}</p>
  ))}</div>
}

function BottomBar({ openPicker }) {
  return <nav className="bottom-bar"><button className="active"><Icon name="home" /><span>Почетна</span></button><button className="scan-tab" onClick={openPicker}><Icon name="camera" size={24} /></button><button><Icon name="info" /><span>За Vredi</span></button></nav>
}

function formatPrice(price) {
  if (!price || price.kind === 'unknown' || price.low_den == null) return null
  const low = Number(price.low_den).toLocaleString('mk-MK')
  const high = Number(price.high_den).toLocaleString('mk-MK')
  return price.low_den === price.high_den ? `${low} ден.` : `${low}–${high} ден.`
}

function sourceName(source) {
  return { pazar3: 'Pazar3', reklama5: 'Reklama5', 'ebay-de': 'eBay.de' }[source] || source || 'Оглас'
}

function sourceBadge(source) {
  return { pazar3: 'P3', reklama5: 'R5', 'ebay-de': 'eB' }[source] || '•'
}

function impactSummary(data) {
  const report = data.impact
  const headline = report?.status !== 'unavailable' ? report?.headline : null
  if (headline && Number.isFinite(Number(headline.value))) {
    const unit = headline.unit === 'kg CO2e' ? 'kg CO₂e' : headline.unit === 'item' ? 'предмет' : headline.unit
    return {
      value: `${Number(headline.value).toLocaleString('mk-MK')} ${unit}`,
      label: headline.label_mk || 'Проценет ефект од избраниот следен чекор',
    }
  }
  if (Number(data.impact_kg) > 0) return {
    value: `${Number(data.impact_kg).toLocaleString('mk-MK')} kg CO₂e`,
    label: 'Потенцијално избегнати емисии од производство',
  }
  return null
}

function ComparableRow({ item }) {
  const evidence = item.used_for_price === false ? ' · провери детали' : item.used_for_price ? ' · користен за процена' : ''
  const contents = <><span className="source-logo">{sourceBadge(item.source)}</span><p><strong>{item.title}</strong><small>{sourceName(item.source)} · пред {item.posted_days_ago ?? '?'} дена{evidence}</small></p><b>{Number(item.price_den).toLocaleString('mk-MK')} ден.</b></>
  return <a className="comparable-row" href={item.url} target="_blank" rel="noreferrer">{contents}</a>
}

async function resizePhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error('Избери фотографија во JPG, PNG или HEIC формат.')
  const image = 'createImageBitmap' in window ? await createImageBitmap(file) : await loadImage(file)
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close?.()
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('Сликата не можеше да се подготви.')),
    'image/jpeg', 0.82,
  ))
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Сликата не може да се отвори.')) }
    image.src = url
  })
}

function Icon({ name, size = 20 }) {
  const paths = {
    spark: <><path d="M12 2l1.5 5.2L19 9l-5.5 1.8L12 16l-1.5-5.2L5 9l5.5-1.8L12 2Z"/><path d="M5 16l.8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8L5 16Z"/></>,
    camera: <><path d="M5 7h3l1.5-2h5L16 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></>,
    arrow: <><path d="M5 12h14"/><path d="m14 7 5 5-5 5"/></>,
    check: <path d="m5 12 4 4L19 6"/>, bolt: <path d="m13 2-8 12h7l-1 8 8-12h-7l1-8Z"/>,
    leaf: <><path d="M20 4C12 4 5 8 5 15c0 3 2 5 5 5 7 0 10-8 10-16Z"/><path d="M4 21c2-6 7-9 12-12"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7h.01"/></>,
    home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></>,
    alert: <><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5"/><path d="M12 17h.01"/></>,
    tag: <><path d="M20 13 13 20l-9-9V4h7l9 9Z"/><circle cx="8.5" cy="8.5" r="1.5"/></>,
    heart: <path d="M20.8 5.8a5.5 5.5 0 0 0-7.8 0L12 6.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/>,
    recycle: <><path d="m7 19-3-5 3-5"/><path d="M4 14h7"/><path d="m17 5 3 5-3 5"/><path d="M20 10h-7"/><path d="m9 5 3-3 3 3"/><path d="M12 2v6"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
