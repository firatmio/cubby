-- Tek sahipli özel rozetler: "Kurucu" yalnız bir hesapta olabilir.
create unique index emblem_specials_founder on emblem_specials (special) where special = 'founder';
