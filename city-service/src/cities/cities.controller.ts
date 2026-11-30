import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AdminApiKeyGuard } from '../auth/admin-api-key.guard.js';
import { CitiesService } from './cities.service.js';
import { CityId } from './city-id.decorator.js';
import type { City, DeletedCity, Page } from './city.js';
import {
  DeleteCityQueryDto,
  ListCitiesQueryDto,
} from './dto/city-query.dto.js';
import { CreateCityDto } from './dto/create-city.dto.js';
import { UpdateCityDto } from './dto/update-city.dto.js';

@Controller('cities')
export class CitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Post()
  @UseGuards(AdminApiKeyGuard)
  async create(
    @Body() body: CreateCityDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<City> {
    const city = await this.cities.create(body);
    response.location(`/cities/${city.id}`);
    return city;
  }

  @Get()
  list(@Query() query: ListCitiesQueryDto): Promise<Page<City>> {
    return this.cities.list(query);
  }

  // Declared before ":id", which would otherwise capture "deleted".
  @Get('deleted')
  @UseGuards(AdminApiKeyGuard)
  listDeleted(@Query() query: ListCitiesQueryDto): Promise<Page<DeletedCity>> {
    return this.cities.listDeleted(query);
  }

  @Get(':id')
  get(@CityId() id: number): Promise<City> {
    return this.cities.get(id);
  }

  @Patch(':id')
  @UseGuards(AdminApiKeyGuard)
  update(@CityId() id: number, @Body() body: UpdateCityDto): Promise<City> {
    return this.cities.update(id, body);
  }

  /** Soft delete is the default, because it can be undone. */
  @Delete(':id')
  @UseGuards(AdminApiKeyGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @CityId() id: number,
    @Query() query: DeleteCityQueryDto,
  ): Promise<void> {
    return this.cities.delete(id, query.soft !== 'false');
  }

  @Post(':id/restore')
  @UseGuards(AdminApiKeyGuard)
  @HttpCode(HttpStatus.OK)
  restore(@CityId() id: number): Promise<City> {
    return this.cities.restore(id);
  }
}
