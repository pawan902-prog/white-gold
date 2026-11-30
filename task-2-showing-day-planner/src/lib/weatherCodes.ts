export interface WeatherCodeInfo {
  label: string;
  severity: 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';
  penalty: number;
}

const CODE_MAP: Record<number, WeatherCodeInfo> = {
  0: { label: 'Clear sky', severity: 'clear', penalty: 0 },
  1: { label: 'Mainly clear', severity: 'clear', penalty: 0 },
  2: { label: 'Partly cloudy', severity: 'cloudy', penalty: 0 },
  3: { label: 'Overcast', severity: 'cloudy', penalty: 4 },
  45: { label: 'Foggy', severity: 'fog', penalty: 14 },
  48: { label: 'Freezing fog', severity: 'fog', penalty: 20 },
  51: { label: 'Light drizzle', severity: 'drizzle', penalty: 14 },
  53: { label: 'Moderate drizzle', severity: 'drizzle', penalty: 20 },
  55: { label: 'Dense drizzle', severity: 'drizzle', penalty: 26 },
  56: { label: 'Freezing drizzle', severity: 'drizzle', penalty: 32 },
  57: { label: 'Heavy freezing drizzle', severity: 'drizzle', penalty: 38 },
  61: { label: 'Light rain', severity: 'rain', penalty: 24 },
  63: { label: 'Moderate rain', severity: 'rain', penalty: 34 },
  65: { label: 'Heavy rain', severity: 'rain', penalty: 46 },
  66: { label: 'Freezing rain', severity: 'rain', penalty: 46 },
  67: { label: 'Heavy freezing rain', severity: 'rain', penalty: 54 },
  71: { label: 'Light snow', severity: 'snow', penalty: 22 },
  73: { label: 'Moderate snow', severity: 'snow', penalty: 34 },
  75: { label: 'Heavy snow', severity: 'snow', penalty: 48 },
  77: { label: 'Snow grains', severity: 'snow', penalty: 22 },
  80: { label: 'Light rain showers', severity: 'rain', penalty: 24 },
  81: { label: 'Moderate rain showers', severity: 'rain', penalty: 34 },
  82: { label: 'Heavy rain showers', severity: 'rain', penalty: 46 },
  85: { label: 'Light snow showers', severity: 'snow', penalty: 24 },
  86: { label: 'Heavy snow showers', severity: 'snow', penalty: 44 },
  95: { label: 'Thunderstorm', severity: 'storm', penalty: 56 },
  96: { label: 'Thunderstorm with hail', severity: 'storm', penalty: 62 },
  99: { label: 'Severe thunderstorm', severity: 'storm', penalty: 68 },
};

export function describeWeatherCode(code: number): WeatherCodeInfo {
  return CODE_MAP[code] ?? { label: 'Mixed conditions', severity: 'cloudy', penalty: 8 };
}
