import { NextResponse } from 'next/server';
import { getForecastForCity } from '@/lib/weatherService';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const city = searchParams.get('city');
  const forceRefresh = searchParams.get('refresh') === '1';

  try {
    const data = await getForecastForCity(city, { forceRefresh });
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Weather data is temporarily unavailable. Please try again.';

    return NextResponse.json(
      { error: message },
      { status: 503 }
    );
  }
}
