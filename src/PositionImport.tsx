import { useState } from 'react'
import { Dialog, Field } from './ui'
import type { Commit } from './forms'
import { importPositions, parsePositions } from './position-import'
import type { PositionRow } from './position-import'
import { money, numberText, today } from './finance'
import type { Finance } from './model'

export function PositionImport({ state, commit, onClose }: { state: Finance; commit: Commit; onClose: () => void }) {
  const [content, setContent] = useState('')
  const [institution, setInstitution] = useState('')
  const [estimated, setEstimated] = useState(false)
  const [rows, setRows] = useState<PositionRow[]>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const candidate = rows && importPositions(state, rows, { institution, estimated, opened: today() })

  async function save() {
    if (!candidate?.added || busy) return
    setBusy(true)
    setMessage('')
    try {
      if (await commit(candidate.state, candidate.added === 1 ? 'Posición guardada.' : `${candidate.added} posiciones guardadas.`)) onClose()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudieron guardar las posiciones.')
    } finally {
      setBusy(false)
    }
  }

  return <Dialog adjustable title="Importar posiciones en USD" onClose={onClose}>
    {rows ? <>
      <p className="form-tip">Cada posición empieza en la fecha de registro. Las coincidencias del mismo intermediario se omiten.</p>
      <div className="table-scroll position-import-preview">
        <table><thead><tr><th>Símbolo</th><th>Cantidad</th><th className="text-right">Costo unitario</th><th className="text-right">Precio inicial</th></tr></thead>
          <tbody>{rows.map(row => <tr key={`${row.kind}:${row.ticker}`}>
            <td><strong>{row.ticker}</strong><small>{row.name}</small></td><td>{numberText(row.quantity, 8)}</td>
            <td className="text-right no-wrap">{row.cost === undefined ? '—' : money(row.cost * 100, 'USD', 4)}</td>
            <td className="text-right no-wrap">{row.price === undefined ? '—' : money(row.price * 100, 'USD', row.price < 1 ? 4 : 2)}</td>
          </tr>)}</tbody></table>
      </div>
      {candidate && candidate.added < rows.length && <p className="notice">{rows.length - candidate.added} coincidencias con posiciones existentes.</p>}
      {message && <p className="form-error" role="alert">{message}</p>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={() => { setRows(undefined); setMessage('') }} disabled={busy}>Volver</button>
        <button className="button primary" type="button" onClick={() => void save()} disabled={busy || !candidate?.added}>{busy ? 'Guardando…' : 'Guardar posiciones'}</button>
      </div>
    </> : <form className="form-grid" onSubmit={event => {
      event.preventDefault()
      try { setRows(parsePositions(content)); setMessage('') }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Revisa los datos de las posiciones.') }
    }}>
      <Field label="Intermediario (opcional)" wide><input maxLength={100} value={institution} onChange={event => setInstitution(event.target.value)} /></Field>
      <Field label="Posiciones separadas por comas" wide><textarea rows={7} maxLength={16000} required value={content}
        onChange={event => setContent(event.target.value)}
        placeholder={'stock,VOO,Vanguard S&P 500,1,450,490\ncrypto,BTC,Bitcoin,0.01,,85000'} /></Field>
      <p className="form-tip wide">Una posición por línea. Usa tipo (stock o crypto), símbolo, nombre, cantidad, costo unitario y precio unitario. Deja un campo vacío si falta el costo o el precio.</p>
      <label className="check-row wide"><input type="checkbox" checked={estimated} onChange={event => setEstimated(event.target.checked)} />Marcar los costos como estimados</label>
      {message && <p className="form-error wide" role="alert">{message}</p>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={onClose}>Cancelar</button>
        <button className="button primary" type="submit">Revisar posiciones</button>
      </div>
    </form>}
  </Dialog>
}
