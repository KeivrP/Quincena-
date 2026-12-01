import { formatAmount, formatBs, formatUsd, toBig, type Money } from '../../lib/money';

export { formatBs, formatUsd };

/**
 * Lo que lee el lector de pantalla para un monto en Bs: «3.542 bolívares con 80» (dirección de
 * diseño, piso de calidad). Sin céntimos: «200 bolívares».
 */
export function spokenBs(value: Money | null | undefined): string {
  const [int, dec] = formatAmount(toBig(value).abs().toFixed(2)).split(',');
  const sign = toBig(value).lt(0) ? 'menos ' : '';
  return dec && dec !== '00' ? `${sign}${int} bolívares con ${dec}` : `${sign}${int} bolívares`;
}

/** «200 dólares con 50». */
export function spokenUsd(value: Money | null | undefined): string {
  const [int, dec] = formatAmount(toBig(value).abs().toFixed(2)).split(',');
  const sign = toBig(value).lt(0) ? 'menos ' : '';
  return dec && dec !== '00' ? `${sign}${int} dólares con ${dec}` : `${sign}${int} dólares`;
}
