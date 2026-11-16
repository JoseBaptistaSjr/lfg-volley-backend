import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateMatchDto } from '../../modules/matches/dto/update-match.dto';

// Valida o comportamento via um DTO real que usa o decorator.
const validate = (payload: object) =>
  validateSync(plainToInstance(UpdateMatchDto, payload), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('IsOptionalNotNull', () => {
  it('deve aceitar campo ausente', () => {
    expect(validate({})).toHaveLength(0);
  });

  it('deve rejeitar null em campo NOT NULL', () => {
    const errors = validate({ location_name: null });
    expect(errors.map((e) => e.property)).toEqual(['location_name']);
  });

  it('deve continuar aceitando null em campo nullable (limpar valor)', () => {
    expect(validate({ pix_key: null, level_filter: null })).toHaveLength(0);
  });
});
