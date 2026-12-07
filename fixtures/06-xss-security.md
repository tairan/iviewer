# Sanitizer regression cases

<script>window.__xss=true</script>

<img src=x onerror="window.__xss=true">

[click](javascript:window.__xss=true)

<svg xmlns="http://www.w3.org/2000/svg" onload="/* event attribute must be removed */"><title>Vector image</title></svg>

![Outside the document folder](../../../etc/passwd)

The paragraph after the rejected content should still appear.
