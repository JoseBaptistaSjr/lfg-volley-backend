import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PlayerLevel } from '../../common/types/enums/user.enums';

// Entidade User. NÃO estende AbstractEntity pois o id vem do Supabase Auth,
// não é gerado pelo banco (@PrimaryColumn em vez de @PrimaryGeneratedColumn).
@Entity('users')
export class User {
  // ID idêntico ao sub do JWT do Supabase Auth
  @PrimaryColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column()
  name: string;

  @Column({ nullable: true, type: 'varchar' })
  avatar_url: string | null;

  @Column({ nullable: true, type: 'varchar' })
  city: string | null;

  @Column({
    type: 'enum',
    enum: PlayerLevel,
    nullable: true,
  })
  self_level: PlayerLevel | null;

  // Array nativo do PostgreSQL. Valores válidos: setter, opposite,
  // outside_hitter, middle_blocker, libero.
  @Column({ type: 'varchar', array: true, nullable: true })
  positions: string[] | null;

  @Column({ default: 0 })
  no_show_count: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
