import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Departamento } from '../../departamento/entities/departamento.entity';

@Entity('ciudades')
@Unique('uq_ciudades_departamento_codigo_aplicacion', [
  'departamento_id',
  'codigo_aplicacion',
])
@Unique('uq_ciudades_departamento_codigo_oficial', [
  'departamento_id',
  'codigo_oficial',
])
export class Ciudad {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  nombre: string;

  @Column({ type: 'int', unsigned: true, nullable: false })
  departamento_id: number;

  @Column({
    name: 'codigo_aplicacion',
    type: 'varchar',
    length: 64,
    nullable: false,
  })
  codigo_aplicacion: string;

  @Column({
    name: 'codigo_oficial',
    type: 'varchar',
    length: 32,
    nullable: true,
    default: null,
  })
  codigo_oficial: string | null;

  @ManyToOne(() => Departamento, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'departamento_id' })
  departamento: Departamento;
}
