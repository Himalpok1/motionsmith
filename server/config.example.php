<?php
// Copy to cast-rapid-private/config.php, beside the website's public_html and
// never inside it. The database, the pictures and a secret are made there.
return [
    // The public ID of a GitHub OAuth app with "Enable Device Flow" turned on.
    // There is no client secret: the device sign-in doesn't use one.
    'client_id' => '',
    // GitHub's number for each person who may approve styles. It is "id" on
    // https://api.github.com/users/NAME. A name can change hands, this can't.
    'admins' => [],
];
