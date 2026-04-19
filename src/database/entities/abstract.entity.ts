import {
  CreateDateColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// Entidade base para todas as entidades do projeto.
// Fornece id UUID gerado pelo banco, created_at e updated_at gerenciados pelo TypeORM.
// NÃO usar BaseEntity do TypeORM — nome reservado e causa conflito de import.
export abstract class AbstractEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
