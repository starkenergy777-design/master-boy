export interface ToolCity { id: string; name: {ka: string; ru: string; en: string}; lat: number; lng: number }
export interface ForecastDay {
  date: string;
  min: number;
  max: number;
  wind: number;
  precipitation: number | null;
  symbol: string;
}
export interface WeatherForecast {
  cityId: string;
  updatedAt: string;
  checkedAt: string;
  stale: boolean;
  days: ForecastDay[];
}
export interface DollarRate {
  buy: number;
  sell: number;
  checkedAt: string;
  stale: boolean;
}
