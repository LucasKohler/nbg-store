-- Totais do Instagram: somam anúncios e Facebook. As colunas antigas continuam sem anúncio
alter table medidas add column views_com_anuncio integer;
alter table medidas add column alcance_com_anuncio integer;
alter table medidas add column curtidas_com_anuncio integer;
alter table medidas add column comentarios_com_anuncio integer;
