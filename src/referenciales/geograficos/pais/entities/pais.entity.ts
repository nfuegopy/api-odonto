import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('paises')
@Unique('uq_paises_nombre', ['nombre'])
@Unique('uq_paises_codigo_aplicacion', ['codigo_aplicacion'])
@Unique('uq_paises_codigo_oficial', ['codigo_oficial'])
export class Pais {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  nombre: string;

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
}
