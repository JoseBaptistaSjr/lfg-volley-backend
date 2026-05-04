import { Expose } from 'class-transformer';

export class AlertResponseDto {
  @Expose()
  id: string;

  @Expose()
  latitude: number;

  @Expose()
  longitude: number;

  @Expose()
  radius_km: number;

  @Expose()
  active: boolean;

  @Expose()
  created_at: Date;
}
