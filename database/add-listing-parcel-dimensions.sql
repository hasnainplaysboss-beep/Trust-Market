-- Additive production migration required by the listing publish endpoint.
-- Existing listings remain valid; new listings can store packed parcel measurements.
alter table listings add column if not exists weight_grams integer;
alter table listings add column if not exists length_cm integer;
alter table listings add column if not exists width_cm integer;
alter table listings add column if not exists height_cm integer;

alter table listings drop constraint if exists listings_weight_grams_check;
alter table listings add constraint listings_weight_grams_check
  check (weight_grams is null or weight_grams between 1 and 30000);

alter table listings drop constraint if exists listings_dimensions_check;
alter table listings add constraint listings_dimensions_check
  check (
    (length_cm is null and width_cm is null and height_cm is null)
    or (
      length_cm is not null and width_cm is not null and height_cm is not null
      and length_cm between 1 and 200
      and width_cm between 1 and 200
      and height_cm between 1 and 200
    )
  );
