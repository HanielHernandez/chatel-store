import type { Metadata } from "next";
import {
  LegalContactLink,
  LegalLink,
  LegalPage,
  LegalSection,
} from "@/components/legal-page";
import { privacyPath } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Términos y condiciones · Chatel",
  description:
    "Las reglas para usar Chatel, la plataforma que conecta compradores con tiendas independientes de Nicaragua.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Términos y condiciones"
      intro={
        <p>
          Estos términos explican cómo funciona Chatel y qué le toca a cada
          quien: a vos como comprador, a las tiendas que venden en Chatel y a
          Chatel. Al crear una cuenta, hacer un pedido o publicar una tienda
          aceptás estos términos. Si no estás de acuerdo, no uses Chatel.
        </p>
      }
    >
      <LegalSection id="que-es-chatel" title="1. Qué es Chatel">
        <p>
          Chatel es una plataforma en línea que conecta a compradores con
          tiendas y emprendimientos independientes de Nicaragua. En Chatel podés
          descubrir tiendas, ver sus productos y enviarles pedidos.
        </p>
        <p>
          <strong>Chatel no vende los productos.</strong> Cada producto lo vende
          la tienda que lo publica. La compra es un acuerdo entre vos y esa
          tienda; Chatel no es parte de ese acuerdo.
        </p>
      </LegalSection>

      <LegalSection id="cuenta" title="2. Tu cuenta">
        <ul>
          <li>
            Para crear una cuenta tenés que tener al menos 18 años, o contar con
            el permiso de tu madre, padre o tutor.
          </li>
          <li>
            Usá tu nombre real y datos de contacto correctos, para que las
            tiendas puedan atender tus pedidos.
          </li>
          <li>
            Cuidá tu contraseña. Sos responsable de lo que se haga con tu
            cuenta. Si creés que alguien más entró a ella, cambiá tu contraseña
            y escribinos.
          </li>
          <li>
            Podés pedirnos que cerremos tu cuenta cuando quieras, escribiendo a{" "}
            <LegalContactLink />.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="pedidos" title="3. Cómo funcionan los pedidos">
        <ul>
          <li>
            Cuando creás un pedido en Chatel, le enviás una{" "}
            <strong>solicitud</strong> a la tienda. Crear un pedido no es un
            pago y no obliga a la tienda a venderte.
          </li>
          <li>
            La tienda revisa el pedido y confirma si tiene los productos, el
            precio final (por ejemplo, si suma un costo de envío o hace un
            ajuste) y cómo y cuándo será la entrega o el retiro. La tienda puede
            aceptar o rechazar tu pedido.
          </li>
          <li>
            La tienda puede contactarte por teléfono o WhatsApp con los datos
            que pusiste en el pedido.
          </li>
          <li>
            Los precios, fotos y descripciones los publica cada tienda. Pueden
            cambiar o tener errores; lo que vale es lo que confirme la tienda.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="pagos" title="4. Pagos">
        <p>
          <strong>Chatel no procesa pagos</strong> ni guarda datos de tarjetas o
          cuentas bancarias. Le pagás directamente a la tienda, por el medio que
          acuerden (efectivo, transferencia u otro). Te recomendamos confirmar
          el pedido y el total con la tienda antes de pagar.
        </p>
      </LegalSection>

      <LegalSection
        id="responsabilidad-tiendas"
        title="5. Lo que le corresponde a cada tienda"
      >
        <p>Cada tienda es la única responsable de:</p>
        <ul>
          <li>
            Los precios, las existencias y la información de sus productos.
          </li>
          <li>La calidad, el estado y la garantía de lo que vende.</li>
          <li>El cobro y los medios de pago que acepta.</li>
          <li>La entrega o el retiro, sus costos y sus tiempos.</li>
          <li>Los cambios, devoluciones y reclamos sobre sus productos.</li>
          <li>
            Cumplir las leyes que le aplican como comercio, incluidas las de
            facturación, impuestos y protección al consumidor.
          </li>
          <li>
            Tratar con cuidado los datos que recibe en cada pedido y usarlos
            solo para atenderlo.
          </li>
        </ul>
        <p>
          Si tenés un problema con un pedido, primero hablá con la tienda. Si no
          se resuelve, escribinos y te ayudamos a contactarla, aunque la
          decisión final sobre el pedido es de la tienda.
        </p>
      </LegalSection>

      <LegalSection id="tiendas" title="6. Si tenés una tienda en Chatel">
        <ul>
          <li>
            Las tiendas se unen a Chatel por invitación. Quien acepta la
            invitación declara que tiene derecho a representar a ese negocio.
          </li>
          <li>
            Mantené actualizados tus productos, precios, existencias, horarios y
            datos de contacto, y respondé los pedidos que recibís.
          </li>
          <li>
            Solo podés publicar productos que tengas derecho a vender y fotos
            que te pertenezcan o que tengas permiso de usar.
          </li>
          <li>
            Los datos de tu tienda (nombre, descripción, contacto, dirección,
            ubicación, horarios, imágenes y productos) se muestran públicamente.
          </li>
          <li>
            Hoy publicar una tienda en Chatel no tiene costo. Si en el futuro
            cobramos un plan, te avisaremos con anticipación y antes de
            cobrarte.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="uso" title="7. Lo que no está permitido">
        <ul>
          <li>Vender o pedir productos ilegales, robados o falsificados.</li>
          <li>Engañar, estafar o hacer pedidos falsos.</li>
          <li>
            Publicar contenido ofensivo, discriminatorio o que no es tuyo.
          </li>
          <li>Hacerte pasar por otra persona o negocio.</li>
          <li>
            Intentar entrar a cuentas ajenas, copiar datos de la plataforma de
            forma masiva o dañar su funcionamiento.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="suspension" title="8. Suspensión de cuentas y tiendas">
        <p>
          Los administradores de Chatel pueden quitar productos o reseñas,
          ocultar o suspender una tienda, o suspender una cuenta, cuando no se
          cumplan estos términos, cuando haya quejas reiteradas o señales de
          fraude, o para proteger a otras personas. Cuando sea posible, te
          explicaremos el motivo. Si creés que fue un error, escribinos.
        </p>
      </LegalSection>

      <LegalSection id="resenas" title="9. Reseñas y contenido">
        <p>
          Las reseñas deben ser honestas, sobre tu experiencia real y
          respetuosas. Se muestran junto con tu nombre. Al publicar contenido en
          Chatel (reseñas, fotos, descripciones) nos permitís mostrarlo en la
          plataforma mientras esté publicado.
        </p>
      </LegalSection>

      <LegalSection id="limites" title="10. Límites de responsabilidad">
        <p>
          Hacemos lo posible para que Chatel funcione bien, pero no podemos
          garantizar que esté siempre disponible ni libre de errores. Como
          Chatel no vende los productos ni cobra los pagos, no responde por los
          productos, pagos, entregas o acuerdos entre compradores y tiendas.
        </p>
        <p>
          Nada en estos términos te quita los derechos que te da la ley de
          Nicaragua como persona consumidora.
        </p>
      </LegalSection>

      <LegalSection id="privacidad" title="11. Tus datos">
        <p>
          Cómo recopilamos y usamos tus datos personales está explicado en la{" "}
          <LegalLink href={privacyPath}>Política de privacidad</LegalLink>.
        </p>
      </LegalSection>

      <LegalSection id="cambios" title="12. Cambios a estos términos">
        <p>
          Podemos actualizar estos términos. Cuando el cambio sea importante te
          avisaremos en el sitio o por correo, y la fecha de arriba mostrará la
          última actualización. Si seguís usando Chatel después del cambio,
          aceptás la nueva versión.
        </p>
      </LegalSection>

      <LegalSection id="ley" title="13. Ley aplicable">
        <p>
          Estos términos se rigen por las leyes de la República de Nicaragua.
        </p>
      </LegalSection>

      <LegalSection id="contacto" title="14. Contacto">
        <p>
          ¿Tenés dudas o un reclamo? Escribinos a <LegalContactLink />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
