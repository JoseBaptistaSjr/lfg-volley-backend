import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  RelationId,
} from 'typeorm';
import { AbstractEntity } from './abstract.entity';
import { User } from './user.entity';

// Token de push por dispositivo. Um usuário pode ter múltiplos dispositivos.
// ON DELETE CASCADE na FK: token sem dono é inútil — única FK com CASCADE.
@Entity('push_tokens')
export class PushToken extends AbstractEntity {
  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @RelationId((pt: PushToken) => pt.user)
  user_id: string;

  @Column({ type: 'varchar' })
  token: string;

  @Column({ type: 'varchar' })
  device_id: string;

  @Column({ type: 'boolean', default: true })
  active: boolean;
}
