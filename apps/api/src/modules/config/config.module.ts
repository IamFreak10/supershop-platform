import { Global, Module } from '@nestjs/common';
import { loadLocalEnvFile, parseEnvironment, type AppEnvironment } from '@supershop/config';

export const APP_ENV = Symbol('APP_ENV');

@Global()
@Module({
  providers: [
    {
      provide: APP_ENV,
      useFactory: (): AppEnvironment => {
        loadLocalEnvFile();
        return parseEnvironment(process.env);
      },
    },
  ],
  exports: [APP_ENV],
})
export class ConfigModule {}
