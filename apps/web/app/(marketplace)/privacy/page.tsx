import type { Metadata } from "next";
import {
  LegalContactLink,
  LegalLink,
  LegalPage,
  LegalSection,
} from "@/components/legal-page";
import { termsPath } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de privacidad · Chatel",
  description:
    "Qué datos personales recopila Chatel, para qué los usa, con quién los comparte y cuáles son tus derechos.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Política de privacidad"
      intro={
        <p>
          En esta página te contamos, en palabras simples, qué datos personales
          recopila Chatel, para qué los usamos, con quién los compartimos y qué
          podés hacer con ellos. No vendemos tus datos a nadie.
        </p>
      }
    >
      <LegalSection id="responsable" title="1. Quién es responsable">
        <p>
          Chatel (chatelmarket.com) es responsable de los datos que se guardan
          en la plataforma. Para cualquier consulta sobre tus datos, escribinos
          a <LegalContactLink />.
        </p>
      </LegalSection>

      <LegalSection id="datos" title="2. Qué datos recopilamos">
        <p>
          <strong>Datos de tu cuenta.</strong> Tu nombre, tu correo y tu
          contraseña (que guardamos cifrada, nadie puede leerla). Si los agregás
          en tu perfil, también tu foto, tu teléfono y tu dirección.
        </p>
        <p>
          <strong>Datos de tus pedidos.</strong> El nombre y el teléfono de
          contacto, si retirás en la tienda o pedís entrega, la dirección de
          entrega, tus notas, los productos, los precios y el historial de
          estados de cada pedido.
        </p>
        <p>
          <strong>Reseñas.</strong> La calificación y el comentario que dejás
          sobre un producto, junto con tu nombre.
        </p>
        <p>
          <strong>Datos de las tiendas.</strong> Si tenés una tienda, guardamos
          su nombre, descripción, teléfono, WhatsApp, correo, dirección,
          ubicación en el mapa, horarios, logo, imágenes, productos y los
          catálogos que subís para importar. Estos datos, salvo los catálogos
          subidos, se muestran públicamente.
        </p>
        <p>
          <strong>Datos técnicos.</strong> Cuando iniciás sesión usamos una
          cookie para mantenerla abierta, y guardamos la dirección IP y el tipo
          de navegador de esa sesión, por seguridad. Tu carrito se guarda solo
          en tu navegador hasta que creás el pedido.
        </p>
        <p>
          <strong>Lo que no recopilamos.</strong> Chatel no procesa pagos, así
          que no recibe ni guarda datos de tarjetas ni de cuentas bancarias.
          Tampoco usamos cookies de publicidad.
        </p>
      </LegalSection>

      <LegalSection id="usos" title="3. Para qué usamos tus datos">
        <ul>
          <li>Crear tu cuenta, iniciar sesión y mantenerla segura.</li>
          <li>
            Enviar tus pedidos a la tienda que elegiste y mostrarte cómo van.
          </li>
          <li>
            Enviarte correos necesarios para el servicio, como recuperar tu
            contraseña, avisar a una tienda de un pedido nuevo o invitar a un
            negocio a Chatel.
          </li>
          <li>Responder tus consultas y reclamos.</li>
          <li>Prevenir fraudes y hacer cumplir los Términos y condiciones.</li>
          <li>Entender cómo se usa Chatel para mejorarlo.</li>
        </ul>
      </LegalSection>

      <LegalSection id="compartir" title="4. Con quién compartimos tus datos">
        <p>
          <strong>Con la tienda de tu pedido.</strong> Cuando hacés un pedido,
          la tienda recibe tu nombre, teléfono, dirección de entrega (si la
          diste), notas y los productos pedidos, para poder atenderlo. Si
          decidís enviar el pedido por WhatsApp, ese mensaje lo manda tu propio
          WhatsApp y aplica la política de privacidad de WhatsApp.
        </p>
        <p>
          <strong>Con proveedores que hacen funcionar Chatel</strong>, solo para
          prestar el servicio:
        </p>
        <ul>
          <li>Neon, donde está la base de datos.</li>
          <li>
            Cloudflare, que aloja el sitio y guarda las imágenes (Cloudflare
            R2).
          </li>
          <li>Resend, que envía los correos.</li>
          <li>
            Anthropic, que lee los catálogos que las tiendas suben para importar
            sus productos.
          </li>
        </ul>
        <p>
          <strong>Con autoridades</strong>, solo si la ley nos obliga.
        </p>
      </LegalSection>

      <LegalSection id="almacenamiento" title="5. Dónde y por cuánto tiempo">
        <p>
          Tus datos se guardan en los servidores de estos proveedores, que
          pueden estar fuera de Nicaragua (por ejemplo, en Estados Unidos). Las
          conexiones con Chatel van cifradas y el acceso a los datos está
          limitado a quienes lo necesitan para operar la plataforma. Ningún
          sistema es perfecto, pero si hubiera un problema de seguridad que te
          afecte, te avisaríamos.
        </p>
        <p>
          Guardamos tus datos mientras tengas una cuenta. Si pedís cerrarla,
          borramos o anonimizamos tus datos personales, salvo lo que debamos
          conservar por ley o para resolver reclamos pendientes. Las tiendas
          pueden conservar los datos de los pedidos que atendieron, según sus
          propias obligaciones.
        </p>
      </LegalSection>

      <LegalSection id="derechos" title="6. Tus derechos">
        <p>Sobre tus datos personales, podés pedirnos:</p>
        <ul>
          <li>Saber qué datos tenemos de vos y recibir una copia.</li>
          <li>Corregirlos. Muchos los podés cambiar vos mismo en tu perfil.</li>
          <li>Que borremos tus datos y cerremos tu cuenta.</li>
          <li>
            Que dejemos de usarlos para algo con lo que no estés de acuerdo.
          </li>
        </ul>
        <p>
          Escribinos a <LegalContactLink /> desde el correo de tu cuenta y te
          respondemos lo antes posible.
        </p>
      </LegalSection>

      <LegalSection id="menores" title="7. Menores de edad">
        <p>
          Chatel no está dirigido a menores de 18 años. Si sos menor, necesitás
          el permiso de tu madre, padre o tutor para crear una cuenta.
        </p>
      </LegalSection>

      <LegalSection id="cambios" title="8. Cambios a esta política">
        <p>
          Si cambiamos esta política, actualizaremos la fecha de arriba y, si el
          cambio es importante, te avisaremos en el sitio o por correo. Leé
          también los{" "}
          <LegalLink href={termsPath}>Términos y condiciones</LegalLink>.
        </p>
      </LegalSection>

      <LegalSection id="contacto" title="9. Contacto">
        <p>
          ¿Tenés dudas sobre tus datos? Escribinos a <LegalContactLink />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
