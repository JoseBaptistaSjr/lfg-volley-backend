import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  RelationId,
} from 'typeorm';
import { AbstractEntity } from './abstract.entity';
import { User } from './user.entity';

// Alerta geoespacial do sistema "Me Avise".
// Dispara push quando uma nova partida é criada no raio configurado.
// ON DELETE CASCADE na FK: alertas sem dono são inúteis.
@Entity('alerts')
export class Alert extends AbstractEntity {
  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @RelationId((a: Alert) => a.user)
  user_id: string;

  // Transformer obrigatório: PostgreSQL retorna DECIMAL como string.
  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  latitude: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  longitude: number;

  @Column({ type: 'int', default: 10 })
  radius_km: number;

  @Column({ type: 'boolean', default: true })
  active: boolean;
}
