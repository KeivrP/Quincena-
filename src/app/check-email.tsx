import { Redirect } from 'expo-router';

/**
 * Ruta vieja de «Me llegó un correo de bienvenida». La activación ahora vive en la hoja «Activar mi
 * cuenta» de la bienvenida (correo + contraseña temporal + 3 pasos), así que esta ruta solo lleva ahí.
 */
export default function CheckEmail() {
  return <Redirect href={{ pathname: '/welcome', params: { abrir: 'activar' } }} />;
}
