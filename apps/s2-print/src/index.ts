import { MarklifeDiscovery, MEDIA } from '@thermal-label/marklife-node';

const DEFAULT_SERIAL_PATH = process.env.S2_PORT || 'COM3';
const DEFAULT_DEVICE_KEY = 'S2';

async function main() {
  const discovery = new MarklifeDiscovery();
  const printer = await discovery.openBluetoothSpp({
    serialPath: DEFAULT_SERIAL_PATH,
    deviceKey: DEFAULT_DEVICE_KEY,
  });

  try {
    const width = 48;
    const height = 16;
    const data = new Uint8Array(width * height * 4).fill(255);
    await printer.print({ width, height, data }, MEDIA.GAP_50X30);
    console.log('S2 출력 요청 완료:', DEFAULT_SERIAL_PATH);
  } finally {
    await printer.close();
  }
}

main().catch((err) => {
  console.error('S2 인쇄 오류:', err);
  process.exit(1);
});
