import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MarklifeDiscovery, MEDIA } from '@thermal-label/marklife-node';

const execFileAsync = promisify(execFile);
const DEFAULT_DEVICE_KEY = 'S2';
const FALLBACK_PORT = 'COM3';

function parseCliPort(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg === '--port' || arg === '-p') {
      const next = argv[i + 1];
      if (next) return next.trim();
    } else if (arg.startsWith('--port=')) {
      const val = arg.slice('--port='.length).trim();
      if (val) return val;
    } else if (/^COM\d+$/i.test(arg)) {
      return arg.toUpperCase();
    }
  }
  return undefined;
}

async function discoverWindowsComCandidates(): Promise<string[]> {
  if (process.platform !== 'win32') return [];

  const psScript = [
    '$ports = Get-CimInstance Win32_SerialPort -ErrorAction SilentlyContinue | Select-Object DeviceID, Name, PNPDeviceID;',
    '$ports | ConvertTo-Json -Compress'
  ].join(' ');

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 5000 }
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];

    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    const prioritized: string[] = [];
    const others: string[] = [];

    for (const item of list) {
      const devId = typeof item?.DeviceID === 'string' ? item.DeviceID.trim().toUpperCase() : '';
      if (!/^COM\d+$/.test(devId)) continue;

      const label = `${item?.Name ?? ''} ${item?.PNPDeviceID ?? ''}`.toLowerCase();
      const isBtOrPrinter =
        label.includes('bth') ||
        label.includes('bluetooth') ||
        label.includes('spp') ||
        label.includes('marklife') ||
        label.includes('s2');

      if (isBtOrPrinter) {
        prioritized.push(devId);
      } else {
        others.push(devId);
      }
    }

    return [...new Set([...prioritized, ...others])];
  } catch {
    return [];
  }
}

async function resolveTargetPorts(): Promise<string[]> {
  const cliPort = parseCliPort(process.argv.slice(2));
  if (cliPort) return [cliPort.toUpperCase()];

  const envPort = process.env.S2_PORT?.trim();
  if (envPort) return [envPort.toUpperCase()];

  const discovered = await discoverWindowsComCandidates();
  if (discovered.length > 0) return discovered;

  return [FALLBACK_PORT];
}

async function openPrinterWithCandidates(discovery: MarklifeDiscovery, ports: string[]) {
  let lastError: unknown;
  for (const serialPath of ports) {
    try {
      const printer = await discovery.openBluetoothSpp({
        serialPath,
        deviceKey: DEFAULT_DEVICE_KEY,
      });
      return { printer, serialPath };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error(`포트 연결 실패: ${ports.join(', ')}`);
}

async function main() {
  const candidatePorts = await resolveTargetPorts();
  console.log('시도할 COM 포트 후보:', candidatePorts.join(', '));

  const discovery = new MarklifeDiscovery();
  const { printer, serialPath } = await openPrinterWithCandidates(discovery, candidatePorts);

  try {
    const width = 48;
    const height = 16;
    const data = new Uint8Array(width * height * 4).fill(255);

    await printer.print({ width, height, data }, MEDIA.GAP_50X30);
    console.log('S2 출력 요청 완료:', serialPath);
  } finally {
    await printer.close();
  }
}

main().catch((err) => {
  console.error('S2 인쇄 오류:', err);
  console.error('사용법: marklife-s2.exe --port COM4 (또는 환경변수 S2_PORT=COM4)');
  process.exit(1);
});
