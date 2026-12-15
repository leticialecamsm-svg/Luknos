-- Data de entrega dos projetos (Projeto para orçamento e Projeto de Alocação de pontos).
alter table design_projects add column if not exists delivery_date date;
