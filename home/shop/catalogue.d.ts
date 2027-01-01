// The shape of the price list, for the build's TypeScript. The list itself and what every field means: catalogue.js.
export interface ISize { id: string; name: string; line: string; price?: number; monthly?: number }
export interface IPart {
  id: string; name: string; line: string; gives: string[];
  price?: number; monthly?: number; sizes?: ISize[]; each?: string; most?: number;
  needs?: string[]; has?: string[]; pays?: string[]; seen?: string; only?: string[];
}
export interface IStart { id: string; name: string; price: number; line: string; gives: string[]; has?: string[]; like?: string; basics?: boolean }
export interface IShelf { id: string; name: string; parts: IPart[] }

export const CURRENCIES: Record<string, { sign: string; rate: number }>;
export const RATES_FROM: string;
export const BASICS: string[];
export const STARTS: IStart[];
export const SHELVES: IShelf[];
export const PAYS: Record<string, { name: string; say: string; from: string }>;
export const SEEN: Record<string, { name: string; url: string }>;
