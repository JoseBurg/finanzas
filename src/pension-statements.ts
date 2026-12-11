import { monthEnd, monthOf } from './finance.ts'
import type { PensionStatement } from './model.ts'

export const validPensionMonth = (month: string) => /^(19\d{2}|20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])$/.test(month)

const fields = ['netReturn', 'mandatory', 'voluntary', 'withdrawals', 'balance'] as const

function pensionAmount(input: string) {
  const text = input.trim()
  if (!text) return
  const normalized = /^[+-]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.')
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(normalized)) throw new Error('Usa importes con hasta dos decimales.')
  const cents = Math.round(Number(normalized) * 100)
  if (!Number.isSafeInteger(cents)) throw new Error('Revisa el importe en pesos.')
  return cents
}

export function pensionStatement(month: string, values: string[], now: string, openingMonth: string): PensionStatement {
  if (!validPensionMonth(month) || month > monthOf(now)) throw new Error('Selecciona un mes válido que ya haya comenzado.')
  const entries = values.map(pensionAmount)
  if (entries.slice(1).some(amount => amount !== undefined && amount < 0)) throw new Error('Aportes, egresos y saldo deben ser positivos o cero.')
  const statement: PensionStatement = { month, date: month === monthOf(now) ? now : monthEnd(month) }
  fields.forEach((field, i) => {
    const value = entries[i]
    if (value !== undefined) statement[field] = value
  })
  if (entries.every(value => value === undefined)) throw new Error('Indica al menos un importe del mes.')
  if (month <= openingMonth && statement.balance === undefined) throw new Error('Incluye el saldo AFP para el mes inicial o meses anteriores.')
  return statement
}

export function parsePensionStatements(text: string, now: string, openingMonth: string) {
  const lines = text.split(/\r?\n/).filter(line => line.trim())
  if (!lines.length || lines.length > 120) throw new Error('Pega entre 1 y 120 meses.')
  const months = new Set<string>()
  return lines.map((line, i) => {
    try {
      const [month, ...values] = line.split(line.includes('\t') ? '\t' : ';').map(value => value.trim())
      if (values.length !== fields.length) throw new Error('Incluye las seis columnas en el orden indicado.')
      if (months.has(month)) throw new Error('Este mes ya aparece en otra fila.')
      const statement = pensionStatement(month, values, now, openingMonth)
      months.add(month)
      return statement
    } catch (error) {
      throw new Error(`Fila ${i + 1}. ${error instanceof Error ? error.message : 'Revisa los datos.'}`)
    }
  })
}
