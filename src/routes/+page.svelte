<script lang="ts">
  import { DataStudio } from '$lib'

  const endpoint = 'https://datasets-server.huggingface.co'
  const dataset = 'cornell-movie-review-data/rotten_tomatoes'
</script>

<div style="padding:16px; height:100vh; box-sizing:border-box">
  <DataStudio {endpoint} {dataset} height="100%" syncUrl />
</div>
