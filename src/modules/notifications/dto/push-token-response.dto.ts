import { Expose } from 'class-transformer';

export class PushTokenResponseDto {
  @Expose()
  id: string;

  @Expose()
  token: string;

  @Expose()
  device_id: string;

  @Expose()
  active: boolean;

  @Expose()
  created_at: Date;
}
