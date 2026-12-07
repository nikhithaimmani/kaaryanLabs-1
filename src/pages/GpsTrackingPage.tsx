import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, Radio, RefreshCw, SatelliteDish } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { PageHeader, StatusText } from '../components/ui.tsx';

export function GpsTrackingPage() {
  const [data, setData] = useState<{
    providerConnected: boolean;
    providerName: string | null;
    telemetryRecords: any[];
    routeStopReference: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGps = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/gps');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Unable to load GPS telemetry state');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGps();
  }, [loadGps]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live GPS & Fleet Telemetry"
        subtitle="Real-time vehicle coordinates, ETA to next stop, speed alerts, and route deviation monitoring."
        actions={
          <button
            type="button"
            onClick={loadGps}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </button>
        }
      />

      {error && <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{error}</div>}

      {/* Honest Provider Connection State */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className={`rounded-md p-2.5 ${data?.providerConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              <SatelliteDish className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {data?.providerConnected ? `Connected: ${data.providerName || 'Hardware GPS Feed'}` : 'GPS Hardware / Mapping Provider Not Connected'}
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
                {data?.providerConnected
                  ? 'Displaying verified telemetry packets received from registered onboard GPS trackers.'
                  : 'No onboard GPS telematics device or external mapping API is currently streaming live coordinates. To prevent fabricated telemetry, simulated vehicle movement is strictly disabled. Connect a GPS provider via GPS_PROVIDER_API_URL or push authenticated device packets to POST /api/gps/ingest.'}
              </p>
            </div>
          </div>
          <StatusText status={data?.providerConnected ? 'Connected' : 'Provider Offline'} />
        </div>

        {data?.telemetryRecords && data.telemetryRecords.length > 0 ? (
          <div className="mt-6 overflow-x-auto border-t border-slate-200 pt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">Vehicle</th>
                  <th className="py-2 pr-4">Route & Driver</th>
                  <th className="py-2 pr-4">Coordinates</th>
                  <th className="py-2 pr-4">Speed</th>
                  <th className="py-2 pr-4">Next Stop / ETA</th>
                  <th className="py-2 pr-4">Last Update</th>
                  <th className="py-2">Alerts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.telemetryRecords.map((g) => (
                  <tr key={g.gps_id}>
                    <td className="py-2.5 pr-4 font-mono font-semibold">{g.registration_number}</td>
                    <td className="py-2.5 pr-4">{g.route_number || 'Unassigned'} · {g.driver_name || 'N/A'}</td>
                    <td className="py-2.5 pr-4 font-mono">{g.latitude.toFixed(4)}, {g.longitude.toFixed(4)}</td>
                    <td className="py-2.5 pr-4 font-mono">{g.speed_kmh} km/h</td>
                    <td className="py-2.5 pr-4">{g.next_stop_name || '—'} {g.eta_minutes ? `(${g.eta_minutes} min)` : ''}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-500">{g.recorded_at}</td>
                    <td className="py-2.5">
                      {g.deviation_alert || g.speed_alert || g.unexpected_stop_alert ? (
                        <StatusText status="Alert Flagged" />
                      ) : (
                        <StatusText status="Nominal" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-6 rounded-md border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <Radio className="mx-auto h-7 w-7 text-slate-400" />
            <div className="mt-2 text-sm font-medium text-slate-800">Awaiting Live GPS Device Packets</div>
            <p className="mt-1 text-xs text-slate-500">
              Configured route stop coordinates are listed below as verified static reference points until live vehicle hardware telemetry is connected.
            </p>
          </div>
        )}
      </div>

      {/* Verified Route Stop Geo-Reference Table */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-blue-700" />
            Configured Route Stop Geo-Coordinates (Static Reference)
          </h3>
          <span className="font-mono text-xs text-slate-500">{data?.routeStopReference?.length || 0} stops</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">Route</th>
                <th className="py-2 pr-4">Seq</th>
                <th className="py-2 pr-4">Stop Name</th>
                <th className="py-2 pr-4">Scheduled Pickup</th>
                <th className="py-2">GPS Coordinates (Lat, Lng)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.routeStopReference || []).map((st) => (
                <tr key={st.stop_id}>
                  <td className="py-2 pr-4 font-mono font-semibold text-blue-700">{st.route_number}</td>
                  <td className="py-2 pr-4 font-mono">{st.stop_sequence}</td>
                  <td className="py-2 pr-4 font-medium text-slate-900">{st.stop_name}</td>
                  <td className="py-2 pr-4 font-mono">{st.pickup_time}</td>
                  <td className="py-2 font-mono text-slate-600">
                    {st.latitude && st.longitude ? `${st.latitude}, ${st.longitude}` : 'Not geocoded'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
