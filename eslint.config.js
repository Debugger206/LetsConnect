import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'dotnet-microservices/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
