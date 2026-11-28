import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Pais } from '../../pais/entities/pais.entity';

export const DEPARTAMENTO_TIPOS = Object.freeze([
  'department',
  'capital',
] as const);

export type DepartamentoTipo = (typeof DEPARTAMENTO_TIPOS)[number];

@Entity('departamentos')
@Unique('uq_departamentos_pais_codigo_aplicacion', [
  'pais_id',
  'codigo_aplicacion',
])
@Unique('uq_departamentos_pais_codigo_oficial', ['pais_id', 'codigo_oficial'])
@Check('chk_departamentos_tipo', "`tipo` IN ('department', 'capital')")
export class Departamento {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  nombre: string;

  @Column({ type: 'int', unsigned: true, nullable: false })
  pais_id: number;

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

  @Column({
    name: 'tipo',
    type: 'varchar',
    length: 20,
    nullable: false,
    default: 'department',
  })
  tipo: DepartamentoTipo;

  @ManyToOne(() => Pais, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'pais_id' })
  pais: Pais;
}
