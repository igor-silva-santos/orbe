import type { FilterOption } from '@/components/filters/FilterSelect';

export const MONTH_OPTIONS: FilterOption[] = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
].map((label, index) => ({ value: String(index + 1), label }));

export const ANIME_SEASON_OPTIONS: FilterOption[] = [
  { value: 'WINTER', label: 'Inverno (jan–mar)' },
  { value: 'SPRING', label: 'Primavera (abr–jun)' },
  { value: 'SUMMER', label: 'Verão (jul–set)' },
  { value: 'FALL', label: 'Outono (out–dez)' },
];

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const toOptions = (values: (string | number)[], format: (value: string) => string = (v) => v): FilterOption[] =>
  values.map((value) => ({ value: String(value), label: format(String(value)) }));

export const countActive = (...values: string[]): number => values.filter((value) => value !== 'todos').length;

export const orUndefined = (value: string): string | undefined => (value === 'todos' ? undefined : value);
