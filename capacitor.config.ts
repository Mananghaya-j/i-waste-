import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.iwaste.mobile',
  appName: 'i-WASTE',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    useLegacyBridge: true
  },
  plugins: {
    CapacitorHttp: {
      enabled: true
    },
    CapacitorUpdater: {
      autoUpdate: 'atBackground',
      appReadyTimeout: 10000,
      autoDeleteFailed: true,
      statsUrl: '',
      publicKey: '-----BEGIN RSA PUBLIC KEY-----\nMIIBCgKCAQEAvQkpTZdnpQaLosulySv21Oz1jJ3dU3QAkGVAS9Tg/WDouKwM7+iZ\npyjrVdNgr4U4tjFP9ECstnNb7VbvcsRQFbEX7HFyztidPv2kgvMtBoBFq3lCaUCA\naj0q4kmxK/Ro4XdudFMWVFAq8OP7D3z6uIsD+a37COcI3b04E6NwWYGgUQzPQy77\npraf/mRpbqusXmgzEcZqyj+ohUR/vCGA2+fEm//YDGpwSZ0jkqwf3ZWRA7ypwjVS\nEuqK2+Rf0DEQPM1rfZBpdBRF+wumxn4BpfK0kUP91/zCnarXMXrA9Q7nzSQxECXl\nE7opdVkY4jGHF/nbXzBo2cRXG3Wme41DNwIDAQAB\n-----END RSA PUBLIC KEY-----\n'
    },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#032c1d',
      showSpinner: false
    }
  }
};

export default config;
