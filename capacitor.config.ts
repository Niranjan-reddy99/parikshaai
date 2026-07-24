import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.parikshagpt.app',
  appName: 'ParikshaGPT',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  android: {
    backgroundColor: '#0f172a',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
      webClientId: '457010037620-j9538hmcbqu96646vitidn5dldhvbmsu.apps.googleusercontent.com',
    },
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
      hidden: false,
      animation: 'NONE',
    },
  },
};

export default config;
