import { UnprocessableEntityException } from '@nestjs/common';
import type { PerioSiteDto, PerioToothDto } from './dto/periodontogram.dto';
import type { PerioEstadoPieza } from './entities/periodontograma.entity';
import { isPermanent } from './odontogram.service';

type Furca = 'furca_v' | 'furca_l' | 'furca_m' | 'furca_d';
const FURCAS: readonly Furca[] = ['furca_v', 'furca_l', 'furca_m', 'furca_d'];

/** Entradas de furcación según la anatomía habitual de cada pieza permanente. */
export function furcationEntries(pieza: number): readonly Furca[] {
  const upper = pieza < 30;
  const position = pieza % 10;
  if (position >= 6)
    return upper ? ['furca_v', 'furca_m', 'furca_d'] : ['furca_v', 'furca_l'];
  if (position === 4 && upper) return ['furca_m', 'furca_d'];
  return [];
}

/**
 * Nivel de inserción clínica = sondaje + recesión (negativa si el margen está por encima
 * del límite amelocementario). Sin ambos datos, o en implantes, no se informa.
 */
export function attachmentLevel(
  estado: PerioEstadoPieza,
  sondaje: number | null,
  recesion: number | null,
): number | null {
  if (estado !== 'presente' || sondaje === null || recesion === null)
    return null;
  return sondaje + recesion;
}

const siteHasData = (s: PerioSiteDto) =>
  [s.sondaje, s.recesion, s.sangrado, s.placa, s.supuracion].some(
    (v) => v !== null && v !== undefined,
  );
const rule = (message: string) =>
  new UnprocessableEntityException({ code: 'PERIO_RULE', message });

/** Reglas de coherencia. Devuelve solo lo que tiene datos: no se guardan filas vacías. */
export function normalizeTeeth(piezas: readonly PerioToothDto[]) {
  return [...piezas]
    .sort((a, b) => a.pieza - b.pieza)
    .flatMap((p) => {
      if (!isPermanent(p.pieza))
        throw rule(`La pieza ${p.pieza} no es una pieza permanente válida.`);
      const sitios = p.sitios.filter(siteHasData);
      const furcas = FURCAS.filter((f) => (p[f] ?? null) !== null);
      const movilidad = p.movilidad ?? null;
      const toothData = furcas.length > 0 || movilidad !== null;
      if (p.estado === 'ausente' && (sitios.length || toothData))
        throw rule(
          `La pieza ${p.pieza} figura ausente: no puede tener mediciones.`,
        );
      if (p.estado === 'implante' && toothData)
        throw rule(
          `La pieza ${p.pieza} es un implante: no lleva movilidad ni furcación dental. Usá la nota.`,
        );
      const allowed = furcationEntries(p.pieza);
      if (furcas.some((f) => !allowed.includes(f)))
        throw rule(`La pieza ${p.pieza} no tiene esa entrada de furcación.`);
      for (const s of sitios) {
        const level = attachmentLevel(
          p.estado,
          s.sondaje ?? null,
          s.recesion ?? null,
        );
        if (level !== null && level < 0)
          throw rule(
            `Pieza ${p.pieza}, sitio ${s.sitio}: la recesión negativa no puede superar la profundidad de sondaje.`,
          );
      }
      const nota = p.nota ?? null;
      if (p.estado === 'presente' && !sitios.length && !toothData && !nota)
        return [];
      return [{ ...p, movilidad, nota, sitios }];
    });
}
