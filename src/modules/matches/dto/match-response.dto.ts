import { Expose, Type } from 'class-transformer';

// Sub-DTO do organizador — expõe apenas dados públicos, sem email
class OrganizerDto {
  @Expose()
  id: string;

  @Expose()
  name: string;

  @Expose()
  avatar_url: string | null;
}

// DTO de resposta para endpoints de partida.
// Nunca retornar a entity Match diretamente.
export class MatchResponseDto {
  @Expose()
  id: string;

  @Expose()
  @Type(() => OrganizerDto)
  organizer: OrganizerDto;

  @Expose()
  title: string | null;

  @Expose()
  modality: string;

  @Expose()
  location_name: string;

  @Expose()
  location_address: string;

  @Expose()
  location_url: string | null;

  @Expose()
  latitude: number;

  @Expose()
  longitude: number;

  @Expose()
  scheduled_at: Date;

  @Expose()
  min_players: number;

  @Expose()
  max_players: number;

  @Expose()
  level_filter: string | null;

  @Expose()
  cost_per_player: number | null;

  // Campos sensíveis — sem @Expose(), gerenciados manualmente em findOne.
  // Default null: sem requesterId ou sem acesso, o campo aparece como null
  // (não omitido) para o cliente saber que o campo existe mas está restrito.
  // Populados condicionalmente em MatchesService.findOne baseado em status
  // do requesterId: organizador sempre vê, CONFIRMED também vê.
  pix_key: string | null = null;
  whatsapp_group_url: string | null = null;

  @Expose()
  confirmation_deadline: Date;

  @Expose()
  cancel_deadline_hours: number;

  @Expose()
  status: string;

  @Expose()
  created_at: Date;

  // Número de jogadores confirmados. Populado manualmente no service
  // após plainToInstance — não existe na entity Match.
  @Expose()
  confirmed_count: number = 0;
}
