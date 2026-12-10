// Configuración del panel web.
// Datos en Supabase: Project Settings > API (o botón "Connect").
// La clave "anon"/"publishable" es pública por diseño: la base solo
// permite leer e insertar lecturas (ver sql/supabase_schema.sql).
// Si se deja vacío, el panel muestra datos de demostración simulados.
window.CONFIG = {
  SUPABASE_URL: "https://vcfcdineivmvwzksmujb.supabase.co",
  SUPABASE_KEY: "sb_publishable_TuXLaa4pSZeG00B3d2N26A_iXsFPBQE",
  ACTUALIZAR_CADA_MS: 3000,
};
