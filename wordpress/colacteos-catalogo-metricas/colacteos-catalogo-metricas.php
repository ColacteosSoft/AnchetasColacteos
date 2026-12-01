<?php
/**
 * Plugin Name: Colácteos Catálogo Métricas
 * Description: Estadísticas privadas del catálogo navideño de Colácteos.
 * Version: 1.1.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Text Domain: colacteos-catalogo-metricas
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

function ccm_table_name() {
    global $wpdb;
    return $wpdb->prefix . 'colacteos_catalog_events';
}

function ccm_allowed_emails() {
    return array(
        'director.mercadeo@colacteos.com',
        'auxiliar.mercadeo@colacteos.com',
        'auxiliar.datosydesarrollo@colacteos.com',
    );
}

function ccm_user_allowed() {
    $user = wp_get_current_user();
    return $user->exists() && in_array( strtolower( $user->user_email ), ccm_allowed_emails(), true );
}

function ccm_activate() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';

    $table = ccm_table_name();
    $charset = $wpdb->get_charset_collate();
    $sql = "CREATE TABLE $table (
        id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
        occurred_at datetime NOT NULL,
        event_type varchar(24) NOT NULL,
        visitor_id varchar(64) NOT NULL,
        session_id varchar(64) NOT NULL,
        page_num tinyint(3) unsigned NOT NULL DEFAULT 0,
        target varchar(20) NOT NULL DEFAULT '',
        PRIMARY KEY  (id),
        KEY occurred_at (occurred_at),
        KEY event_type (event_type),
        KEY visitor_id (visitor_id),
        KEY page_num (page_num)
    ) $charset;";
    dbDelta( $sql );
}
register_activation_hook( __FILE__, 'ccm_activate' );

function ccm_register_routes() {
    register_rest_route(
        'colacteos-catalogo/v1',
        '/event',
        array(
            'methods'             => 'POST',
            'callback'            => 'ccm_record_event',
            'permission_callback' => '__return_true',
        )
    );
}
add_action( 'rest_api_init', 'ccm_register_routes' );

function ccm_record_event( $request ) {
    global $wpdb;

    $origin = $request->get_header( 'origin' );
    if ( $origin ) {
        $request_host = strtolower( (string) wp_parse_url( $origin, PHP_URL_HOST ) );
        $site_host = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
        $request_host = preg_replace( '/^www\./', '', $request_host );
        $site_host = preg_replace( '/^www\./', '', $site_host );
        if ( ! $request_host || $request_host !== $site_host ) {
            return new WP_Error( 'ccm_origin', 'Origen no permitido.', array( 'status' => 403 ) );
        }
    }

    $remote = isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    if ( $remote ) {
        $key = 'ccm_limit_' . substr( hash_hmac( 'sha256', $remote, wp_salt( 'auth' ) ), 0, 32 );
        $count = (int) get_transient( $key );
        if ( $count >= 90 ) {
            return new WP_Error( 'ccm_limit', 'Demasiados eventos.', array( 'status' => 429 ) );
        }
        set_transient( $key, $count + 1, MINUTE_IN_SECONDS );
    }

    $data = $request->get_json_params();
    if ( ! is_array( $data ) ) {
        return new WP_Error( 'ccm_json', 'Datos inválidos.', array( 'status' => 400 ) );
    }

    $event = isset( $data['event'] ) && is_string( $data['event'] ) ? sanitize_key( $data['event'] ) : '';
    $allowed_events = array( 'view', 'page_view', 'contact_open', 'call_click', 'whatsapp_click', 'download_click', 'share_click' );
    $visitor = isset( $data['visitor'] ) && is_string( $data['visitor'] ) ? $data['visitor'] : '';
    $session = isset( $data['session'] ) && is_string( $data['session'] ) ? $data['session'] : '';
    $page = isset( $data['page'] ) && is_numeric( $data['page'] ) ? absint( $data['page'] ) : 0;
    $target = isset( $data['target'] ) && is_string( $data['target'] ) ? preg_replace( '/\D/', '', $data['target'] ) : '';

    if ( ! in_array( $event, $allowed_events, true )
        || ! preg_match( '/^[a-zA-Z0-9-]{8,64}$/', $visitor )
        || ! preg_match( '/^[a-zA-Z0-9-]{8,64}$/', $session )
        || $page > 5
        || ( in_array( $event, array( 'page_view', 'download_click' ), true ) && $page < 1 )
        || ( in_array( $event, array( 'call_click', 'whatsapp_click' ), true ) && ! $target )
        || ( $target && ! preg_match( '/^\d{10,15}$/', $target ) ) ) {
        return new WP_Error( 'ccm_data', 'Evento inválido.', array( 'status' => 400 ) );
    }

    $saved = $wpdb->insert(
        ccm_table_name(),
        array(
            'occurred_at' => current_time( 'mysql' ),
            'event_type'  => $event,
            'visitor_id'  => $visitor,
            'session_id'  => $session,
            'page_num'    => $page,
            'target'      => $target,
        ),
        array( '%s', '%s', '%s', '%s', '%d', '%s' )
    );
    if ( false === $saved ) {
        return new WP_Error( 'ccm_storage', 'No se pudo registrar el evento.', array( 'status' => 500 ) );
    }
    return rest_ensure_response( array( 'ok' => true ) );
}

function ccm_admin_menu() {
    if ( ! ccm_user_allowed() ) {
        return;
    }
    add_menu_page(
        'Métricas del catálogo',
        'Métricas catálogo',
        'read',
        'colacteos-catalogo-metricas',
        'ccm_render_dashboard',
        'dashicons-chart-bar',
        30
    );
}
add_action( 'admin_menu', 'ccm_admin_menu' );

function ccm_render_dashboard() {
    if ( ! ccm_user_allowed() || ! current_user_can( 'read' ) ) {
        wp_die( esc_html__( 'No tienes acceso a estas métricas.', 'colacteos-catalogo-metricas' ), '', array( 'response' => 403 ) );
    }

    global $wpdb;
    $table = ccm_table_name();
    $days = isset( $_GET['days'] ) ? absint( wp_unslash( $_GET['days'] ) ) : 30;
    if ( ! in_array( $days, array( 7, 30, 90, 365 ), true ) ) {
        $days = 30;
    }
    $since = wp_date( 'Y-m-d H:i:s', time() - $days * DAY_IN_SECONDS );

    $counts = $wpdb->get_results(
        $wpdb->prepare( "SELECT event_type, COUNT(*) AS total FROM $table WHERE occurred_at >= %s GROUP BY event_type", $since ),
        ARRAY_A
    );
    $totals = array_fill_keys( array( 'view', 'page_view', 'contact_open', 'call_click', 'whatsapp_click', 'download_click', 'share_click' ), 0 );
    foreach ( $counts as $row ) {
        if ( array_key_exists( $row['event_type'], $totals ) ) {
            $totals[ $row['event_type'] ] = (int) $row['total'];
        }
    }
    $visitors = (int) $wpdb->get_var(
        $wpdb->prepare( "SELECT COUNT(DISTINCT visitor_id) FROM $table WHERE event_type = 'view' AND occurred_at >= %s", $since )
    );
    $sessions = (int) $wpdb->get_var(
        $wpdb->prepare( "SELECT COUNT(DISTINCT session_id) FROM $table WHERE event_type = 'view' AND occurred_at >= %s", $since )
    );
    $page_rows = $wpdb->get_results(
        $wpdb->prepare( "SELECT page_num, COUNT(*) AS total FROM $table WHERE event_type = 'page_view' AND occurred_at >= %s GROUP BY page_num ORDER BY page_num", $since ),
        ARRAY_A
    );
    $contact_rows = $wpdb->get_results(
        $wpdb->prepare( "SELECT target, event_type, COUNT(*) AS total FROM $table WHERE event_type IN ('call_click','whatsapp_click') AND occurred_at >= %s GROUP BY target, event_type ORDER BY target, event_type", $since ),
        ARRAY_A
    );
    $daily_rows = $wpdb->get_results(
        $wpdb->prepare( "SELECT DATE(occurred_at) AS day, COUNT(*) AS total FROM $table WHERE event_type = 'view' AND occurred_at >= %s GROUP BY DATE(occurred_at) ORDER BY day", $since ),
        ARRAY_A
    );
    $pages = array_fill( 1, 5, 0 );
    foreach ( $page_rows as $row ) {
        $number = (int) $row['page_num'];
        if ( $number >= 1 && $number <= 5 ) {
            $pages[ $number ] = (int) $row['total'];
        }
    }
    $contacts = array();
    foreach ( $contact_rows as $row ) {
        if ( ! isset( $contacts[ $row['target'] ] ) ) {
            $contacts[ $row['target'] ] = array( 'call_click' => 0, 'whatsapp_click' => 0 );
        }
        $contacts[ $row['target'] ][ $row['event_type'] ] = (int) $row['total'];
    }
    $daily = array();
    foreach ( $daily_rows as $row ) {
        $daily[ $row['day'] ] = (int) $row['total'];
    }
    $max_daily = max( 1, count( $daily ) ? max( $daily ) : 1 );
    $contact_rate = $totals['view'] ? round( 100 * $totals['contact_open'] / $totals['view'], 1 ) : 0;
    ?>
    <div class="wrap ccm-dashboard">
        <h1>Métricas del catálogo navideño</h1>
        <p>Visitas y acciones registradas en el catálogo. Los visitantes únicos son dispositivos aproximados; los clics no confirman que se completó una llamada o se envió un mensaje.</p>
        <nav class="ccm-filters" aria-label="Periodo">
            <?php foreach ( array( 7, 30, 90, 365 ) as $option ) : ?>
                <a class="<?php echo $option === $days ? 'active' : ''; ?>" href="<?php echo esc_url( add_query_arg( array( 'page' => 'colacteos-catalogo-metricas', 'days' => $option ), admin_url( 'admin.php' ) ) ); ?>"><?php echo esc_html( $option ); ?> días</a>
            <?php endforeach; ?>
        </nav>
        <div class="ccm-cards">
            <?php
            $cards = array(
                'Visitas' => $totals['view'],
                'Visitantes únicos aprox.' => $visitors,
                'Sesiones' => $sessions,
                'Abrieron Contactar' => $totals['contact_open'],
                'Clics en Llamar' => $totals['call_click'],
                'Clics en WhatsApp' => $totals['whatsapp_click'],
                'Aperturas por 100 visitas' => $contact_rate,
                'Páginas vistas' => $totals['page_view'],
            );
            foreach ( $cards as $title => $value ) :
                ?>
                <div class="ccm-card"><span><?php echo esc_html( $title ); ?></span><strong><?php echo esc_html( $value ); ?></strong></div>
            <?php endforeach; ?>
        </div>
        <div class="ccm-grid">
            <section class="ccm-panel"><h2>Visitas por día</h2><div class="ccm-chart">
                <?php for ( $i = min( 14, $days ) - 1; $i >= 0; $i-- ) :
                    $day = wp_date( 'Y-m-d', time() - $i * DAY_IN_SECONDS );
                    $value = isset( $daily[ $day ] ) ? $daily[ $day ] : 0;
                    $height = max( 2, round( 100 * $value / $max_daily ) );
                    ?>
                    <div class="ccm-bar-wrap" title="<?php echo esc_attr( $day . ': ' . $value . ' visitas' ); ?>"><div class="ccm-bar" style="height:<?php echo esc_attr( $height ); ?>%"></div><span><?php echo esc_html( wp_date( 'd/m', time() - $i * DAY_IN_SECONDS ) ); ?></span></div>
                <?php endfor; ?>
            </div></section>
            <section class="ccm-panel"><h2>Páginas más vistas</h2><table class="widefat striped"><thead><tr><th>Página</th><th>Visualizaciones</th></tr></thead><tbody>
                <?php foreach ( $pages as $number => $total ) : ?><tr><td><?php echo esc_html( $number ); ?></td><td><?php echo esc_html( $total ); ?></td></tr><?php endforeach; ?>
            </tbody></table></section>
            <section class="ccm-panel"><h2>Contactos por número</h2><table class="widefat striped"><thead><tr><th>Número</th><th>Llamar</th><th>WhatsApp</th></tr></thead><tbody>
                <?php foreach ( $contacts as $number => $types ) : ?><tr><td><?php echo esc_html( $number ); ?></td><td><?php echo esc_html( $types['call_click'] ); ?></td><td><?php echo esc_html( $types['whatsapp_click'] ); ?></td></tr><?php endforeach; ?>
            </tbody></table></section>
            <section class="ccm-panel"><h2>Otras acciones</h2><p>Descargas de página: <strong><?php echo esc_html( $totals['download_click'] ); ?></strong></p><p>Clics en Compartir: <strong><?php echo esc_html( $totals['share_click'] ); ?></strong></p></section>
        </div>
    </div>
    <style>
    .ccm-dashboard{max-width:1250px}.ccm-dashboard>p{max-width:850px;color:#526070}.ccm-filters{display:flex;gap:8px;margin:18px 0}.ccm-filters a{padding:7px 12px;border:1px solid #c7d1df;border-radius:7px;text-decoration:none;background:#fff}.ccm-filters a.active{background:#20366c;color:#fff;border-color:#20366c}.ccm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:16px 0 22px}.ccm-card,.ccm-panel{background:#fff;border:1px solid #dce2eb;border-radius:12px;box-shadow:0 3px 12px #10234a0b}.ccm-card{padding:17px}.ccm-card span{display:block;color:#59677a;font-size:13px}.ccm-card strong{display:block;margin-top:8px;font-size:28px;color:#20366c}.ccm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ccm-panel{padding:19px}.ccm-panel h2{margin:0 0 17px}.ccm-chart{height:205px;display:flex;align-items:end;gap:5px;border-bottom:1px solid #cad5e3}.ccm-bar-wrap{flex:1;height:100%;display:flex;align-items:center;justify-content:end;flex-direction:column;min-width:0}.ccm-bar{width:100%;max-width:29px;background:linear-gradient(#edc967,#b89b49);border-radius:5px 5px 0 0}.ccm-bar-wrap span{font-size:9px;color:#5a677a;white-space:nowrap;margin:4px 0 -18px}.ccm-chart{margin-bottom:20px}@media(max-width:850px){.ccm-grid{grid-template-columns:1fr}}
    </style>
    <?php
}
